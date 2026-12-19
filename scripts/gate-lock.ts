#!/usr/bin/env bun
// Machine-wide admission control for the heavy step of
// `scripts/hooks/pre-commit` (#936). Wraps a command in an exclusive
// lock so that only one session at a time runs it:
//
//   bun scripts/gate-lock.ts -- bun run --cwd app test:unit:coverage
//
// Why this exists. `app/vite.config.ts` runs its `client` project in
// browser mode, so the gate's `test:unit:coverage` step starts headless
// Chromium and peaks at ~4.9 GB after #935 capped the browser pool.
// Several Claude Code sessions work this repo at once (up to 9
// worktrees, see docs/agents/worktree-flow-reference.md), each free to commit
// whenever it likes. Two of those gates fit on a 24 GB machine whose
// non-repo residents already come to ~10.5 GB; three do not, and about
// 3.5 GB of each gate is fixed cost that no worker count removes. So
// capping one run cannot buy the third concurrent run -- only admission
// control can. See docs/testing/gates.md, "The memory this gate costs".
//
// The rule this is built around: a gate that wedges every commit is
// worse than the memory pressure it prevents. Every path through the
// lock bookkeeping therefore fails OPEN -- an unreadable lock, an
// unreachable git dir, an owner that was killed, a lock older than any
// real run -- and the wrapped command runs anyway. The only thing this
// script is allowed to do to a commit is delay it.
//
// The reclaim decision (`inspectLock`) is pure and exported for direct
// unit testing; the fail-open paths are exercised as a subprocess, the
// same way scripts/testdb-reap.test.ts covers .claude/hooks/testdb-reap.ts.

import fs from 'node:fs'; // node-import:ignore: mkdirSync (atomic EEXIST test-and-set), renameSync, rmSync, utimesSync, statSync; Bun has no equivalents
import path from 'node:path'; // node-import:ignore: path.join/resolve/dirname/basename; Bun has no path API
import { runOrThrow } from '../.claude/hooks/run.ts';

// How long a held lock may go WITHOUT A HEARTBEAT before a waiter takes
// it -- not how long it may be held. A live holder touches the lock
// directory every HEARTBEAT_MS for as long as its command runs, so a
// slow gate is never mistaken for an abandoned one however long it takes.
// Without that heartbeat this threshold would be a run-time limit, and a
// gate queued behind two others on a memory-pressured machine would have
// its lock taken while it was demonstrably still working -- two gates
// running at once, the exact thing this exists to prevent.
//
// Five minutes is therefore 60 consecutive missed beats. It only ever
// applies to a lock this script did not finish writing or updating: a
// holder that was killed is caught immediately by the liveness check
// below, which needs no threshold at all. The same "generously above
// anything a live run could produce" reasoning as REAP_THRESHOLD_MS in
// .claude/hooks/e2e-stack-reap.ts; reclaiming too late only delays a commit
// that was already waiting, and reclaiming too early runs two gates.
export const STALE_LOCK_MS = 5 * 60 * 1000;

// Test seam: a spec cannot wait 5 seconds per assertion to watch a
// heartbeat land. Not a user-facing knob.
const HEARTBEAT_MS = Number(process.env.GATE_LOCK_HEARTBEAT_MS) || 5 * 1000;

// A commit is an interactive act, so the wait has to be legible while it
// happens. First notice goes out as soon as we know we are queued; after
// that, one line per interval so the session reads as waiting rather
// than hung.
const POLL_INTERVAL_MS = 500;
const WAIT_NOTICE_INTERVAL_MS = 15 * 1000;

const LOCK_DIR_NAME = 'pre-commit-gate.lock';
const OWNER_FILE_NAME = 'owner.json';

// Set this to any non-empty value to run the command with no lock at
// all. Documented in docs/testing/gates.md next to the memory section.
const SKIP_ENV_VAR = 'SKIP_GATE_LOCK';

// Test seam only: relocates the lock so a spec never touches the real
// `.git`. Not documented as a user-facing knob.
const LOCK_DIR_ENV_VAR = 'GATE_LOCK_DIR';

// Test seam only: widens the window between taking the lock and spawning
// the wrapped command, so a spec can land a signal inside it on purpose
// rather than by luck (#1164). Zero everywhere else, including CI. Not a
// user-facing knob.
const PRE_SPAWN_DELAY_MS =
  Number(process.env.GATE_LOCK_PRE_SPAWN_DELAY_MS) || 0;

// Test seam only: widens the window between `owner.json` becoming
// visible and `acquire()` returning control to `main()`, so a spec can
// land a signal inside it on purpose rather than by luck (#1195). Zero
// everywhere else, including CI. Not a user-facing knob.
const POST_ACQUIRE_DELAY_MS =
  Number(process.env.GATE_LOCK_POST_ACQUIRE_DELAY_MS) || 0;

export interface LockOwner {
  pid: number;
  label: string;
  startedAtMs: number;
}

export type LockVerdict =
  { action: 'wait' } | { action: 'reclaim'; reason: string };

// The one place that decides whether another session's lock may be taken
// away. `sinceHeartbeatMs` comes from the lock directory's own mtime,
// which mkdir sets atomically at creation and the holder refreshes while
// it works -- not from the owner file, which is written a moment later
// and is therefore absent during a live holder's startup. A missing or
// unreadable owner (`owner === null`) must never be reclaim-on-sight for
// that reason; it falls through to the heartbeat gate, which a freshly
// created lock cannot fail.
export function inspectLock(
  sinceHeartbeatMs: number,
  owner: LockOwner | null,
  isAlive: (pid: number) => boolean,
  staleMs: number = STALE_LOCK_MS
): LockVerdict {
  if (owner && !isAlive(owner.pid)) {
    return { action: 'reclaim', reason: `owner process ${owner.pid} is gone` };
  }
  if (sinceHeartbeatMs > staleMs) {
    return {
      action: 'reclaim',
      reason: `no heartbeat for ${Math.round(sinceHeartbeatMs / 1000)}s, past the ${Math.round(staleMs / 1000)}s staleness gate`,
    };
  }
  return { action: 'wait' };
}

// EPERM means the pid exists and belongs to someone else -- alive. Only
// ESRCH proves it is gone. Anything else (a pid of 0, a malformed owner
// file) is treated as alive, because the age gate will clear it anyway
// and "assume alive" is the side that never runs two gates at once.
export function isProcessAlive(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

// Every worktree of this checkout has to contend for the SAME lock, so
// it goes in the git *common* directory (the main checkout's `.git`),
// which `git rev-parse --git-common-dir` answers identically from any
// worktree. A per-worktree `.git` file would give each session its own
// private lock and coordinate nothing.
const git = (...arguments_: string[]): string =>
  runOrThrow(['git', ...arguments_]).trim();

export function resolveLockDirectory(): string {
  const override = process.env[LOCK_DIR_ENV_VAR];
  if (override) return override;
  return path.join(
    path.resolve(git('rev-parse', '--git-common-dir')),
    LOCK_DIR_NAME
  );
}

function readOwner(lockDirectory: string): LockOwner | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(lockDirectory, OWNER_FILE_NAME), 'utf8')
    ) as LockOwner;
    return typeof parsed.pid === 'number' ? parsed : null;
  } catch {
    return null; // not written yet, or unreadable -- the age gate decides
  }
}

// What a waiting session calls the holder. The worktree directory name
// is the one label a person can act on -- it is what `git worktree list`
// and the terminal title both show.
function describeSelf(): string {
  try {
    return path.basename(git('rev-parse', '--show-toplevel'));
  } catch {
    return path.basename(process.cwd());
  }
}

// `mkdir` without `recursive` is the atomic test-and-set: exactly one
// caller creates the directory, everyone else gets EEXIST. macOS ships
// no `flock` binary, which is why this is a bun script rather than a
// shell one-liner.
function hasAcquired(lockDirectory: string): boolean {
  try {
    fs.mkdirSync(lockDirectory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
  const owner: LockOwner = {
    pid: process.pid,
    label: describeSelf(),
    startedAtMs: Date.now(),
  };
  try {
    fs.writeFileSync(
      path.join(lockDirectory, OWNER_FILE_NAME),
      `${JSON.stringify(owner)}\n`
    );
  } catch {
    // Held either way -- the owner file is for the waiter's message
    // and its liveness check, not for the mutual exclusion itself.
  }
  return true;
}

// Keeps the lock's mtime moving while the wrapped command runs, so the
// staleness gate measures abandonment rather than duration. Returns the
// stop function; failures are swallowed, because a heartbeat that cannot
// write is a lock someone will reclaim in five minutes, not a reason to
// fail a commit.
function startHeartbeat(lockDirectory: string): () => void {
  const timer = setInterval(() => {
    try {
      const now = new Date();
      fs.utimesSync(lockDirectory, now, now);
    } catch {
      // see above
    }
  }, HEARTBEAT_MS);
  timer.unref();
  return () => clearInterval(timer);
}

// Reclaiming by `rm -rf` on the lock directory is a race: two waiters
// can both judge the same lock stale, the first removes it and takes a
// fresh one, and the second then deletes THAT and takes one too, leaving
// two gates running. Renaming is atomic and single-winner -- the loser
// gets ENOENT and simply goes round the loop again.
function reclaim(lockDirectory: string): void {
  const parked = `${lockDirectory}.stale-${Date.now()}-${process.pid}`;
  fs.renameSync(lockDirectory, parked);
  fs.rmSync(parked, { recursive: true, force: true });
}

// Removes the lock only on positive proof that it is still ours: an
// owner file naming this pid. A waiter that reclaimed our lock mid-run
// has already created a fresh directory at the same path, and deleting
// *that* would let a third session in alongside it. Both ways the proof
// can fail -- a successor whose owner file names another pid, and a
// successor that has not written one yet -- therefore mean "leave it
// alone". Anything left behind is cleared by the staleness gate, which
// is the cheap direction; a wrong removal is not.
//
// The lock directory's inode cannot stand in for this proof, which is
// the obvious alternative and does not work: a filesystem is free to
// hand a successor's directory the inode the removed one just gave up,
// and APFS does.
function release(lockDirectory: string): void {
  try {
    if (readOwner(lockDirectory)?.pid !== process.pid) return;
    fs.rmSync(lockDirectory, { recursive: true, force: true });
  } catch {
    // A lock we cannot remove is cleared by the next session's
    // staleness gate. Never let cleanup fail a commit that passed.
  }
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

// Blocks until the lock is ours. Throws only on something genuinely
// unexpected, which main() turns into an unlocked run.
async function acquire(
  lockDirectory: string,
  notify: (message: string) => void
): Promise<void> {
  let announcedAtMs = 0;
  for (;;) {
    if (hasAcquired(lockDirectory)) {
      if (POST_ACQUIRE_DELAY_MS > 0) await sleep(POST_ACQUIRE_DELAY_MS);
      return;
    }

    let sinceHeartbeatMs: number;
    try {
      sinceHeartbeatMs = Date.now() - fs.statSync(lockDirectory).mtimeMs;
    } catch {
      // Vanished between the mkdir and the stat. Retry, but never
      // in a tight spin -- this runs on the machine the lock exists
      // to relieve.
      await sleep(POLL_INTERVAL_MS);
      continue;
    }
    const owner = readOwner(lockDirectory);
    const verdict = inspectLock(sinceHeartbeatMs, owner, isProcessAlive);
    if (verdict.action === 'reclaim') {
      try {
        reclaim(lockDirectory);
        notify(`gate-lock: reclaimed a stale lock (${verdict.reason})`);
        continue; // straight back to mkdir: the lock is free now
      } catch {
        // Another waiter reclaimed it first.
      }
      await sleep(POLL_INTERVAL_MS);
      continue;
    }

    const now = Date.now();
    if (now - announcedAtMs >= WAIT_NOTICE_INTERVAL_MS) {
      // How long the holder has been *running*, which is what a
      // person waiting wants to know -- the mtime now answers "when
      // was the last heartbeat", so it cannot serve here.
      const held = Math.round(
        (owner ? now - owner.startedAtMs : sinceHeartbeatMs) / 1000
      );
      const who = owner
        ? `${owner.label} (pid ${owner.pid})`
        : 'another session';
      notify(
        `gate-lock: waiting on ${who}'s test run, running for ${held}s. Nothing is hung. Set ${SKIP_ENV_VAR}=1 to skip the lock.`
      );
      announcedAtMs = now;
    }
    await sleep(POLL_INTERVAL_MS);
  }
}

async function runCommand(
  argv: string[],
  onSpawn?: () => void
): Promise<number> {
  const [command, ...arguments_] = argv;
  if (command === undefined) {
    // main() already refuses an empty command before calling here; this
    // guard exists only so spawn() below sees a definite string.
    throw new Error('runCommand: argv must have at least one element');
  }
  const child = Bun.spawn([command, ...arguments_], {
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  // Tells the caller a child now exists, so a handler armed before
  // this point can stand aside for the forwarders below (#1164).
  onSpawn?.();
  // Forward the interrupt rather than dying under it, so the
  // `finally` in main() still gets to release the lock. Without
  // this, a Ctrl-C during the gate leaves a held lock behind for
  // the age gate to clear five minutes later.
  const forward = (signal: NodeJS.Signals) => () => child.kill(signal);
  const onInt = forward('SIGINT');
  const onTerm = forward('SIGTERM');
  process.on('SIGINT', onInt);
  process.on('SIGTERM', onTerm);
  try {
    const code = await child.exited;
    return child.signalCode ? 1 : code;
  } finally {
    process.off('SIGINT', onInt);
    process.off('SIGTERM', onTerm);
  }
}

function doNothing(): void {}

async function main(argv: string[]): Promise<number> {
  const command = argv[0] === '--' ? argv.slice(1) : argv;
  if (command.length === 0) {
    console.error(
      `gate-lock: usage: bun scripts/gate-lock.ts -- <command> [args...]`
    );
    return 2;
  }
  const skip = process.env[SKIP_ENV_VAR];
  if (skip) return runCommand(command);

  /*
   * #1164 armed this handler after `acquire()` returned, reasoning that
   * the lock was "held from the line above". It was not: `acquire()` is
   * `async`, and even a synchronous `hasAcquired` still resolves through
   * a microtask, so control returns to `main()` one tick after
   * `owner.json` is visible on disk -- and a SIGINT/SIGTERM delivered in
   * that tick, or in the handful of synchronous statements between the
   * `await` and `process.on()`, still takes its DEFAULT action: the
   * process dies where it stands, the `finally` below never runs, and
   * the lock stands until the age gate clears it five minutes later
   * (#1195). `releaseOnSignal` therefore has to be armed BEFORE
   * `acquire()` is even called, not after it returns.
   *
   * Arming this early means the handler can fire while we are still
   * WAITING on someone else's lock (not holding one at all). That is
   * safe by construction: `release()` only removes a lock directory
   * whose owner file names our own pid, so on any lock we do not
   * actually hold it is a no-op.
   *
   * Once we do hold the lock, the release stands aside as soon as a
   * child exists -- `runCommand`'s own forwarder kills the child, the
   * child's `close` resolves, and the `finally` releases the normal way.
   * Registering a listener at all is what suppresses the default action,
   * so the window is covered from the moment we start trying to acquire,
   * not only once we succeed.
   */
  let lockDirectory = '';
  let stopHeartbeat: () => void = doNothing;
  let hasChild = false;
  const releaseOnSignal = () => {
    if (hasChild) return;
    stopHeartbeat();
    if (lockDirectory) release(lockDirectory);
    process.exit(1);
  };
  const arm = () => {
    process.on('SIGINT', releaseOnSignal);
    process.on('SIGTERM', releaseOnSignal);
  };
  const unarm = () => {
    process.off('SIGINT', releaseOnSignal);
    process.off('SIGTERM', releaseOnSignal);
  };
  arm();

  try {
    lockDirectory = resolveLockDirectory();
    fs.mkdirSync(path.dirname(lockDirectory), { recursive: true });
    await acquire(lockDirectory, (message) => console.error(message));
  } catch (error) {
    // No git dir, an unwritable parent, a lock directory we cannot
    // reason about -- none of it may stop a commit. Say so and run,
    // and hand the signal back to `runCommand`'s own forwarders rather
    // than double-handling it.
    unarm();
    console.error(
      `gate-lock: running without the lock (${(error as Error).message})`
    );
    return runCommand(command);
  }

  stopHeartbeat = startHeartbeat(lockDirectory);

  try {
    if (PRE_SPAWN_DELAY_MS > 0) {
      await sleep(PRE_SPAWN_DELAY_MS);
    }
    return await runCommand(command, () => (hasChild = true));
  } finally {
    unarm();
    stopHeartbeat();
    release(lockDirectory);
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
