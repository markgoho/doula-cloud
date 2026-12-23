/**
 * `scripts/gate-lock.ts` -- the exclusive lock the pre-commit gate's
 * heavy step runs under, so that several concurrent sessions cannot all
 * start headless Chromium at once (#936). See that file's header and
 * docs/testing/gates.md's "The memory this gate costs" section.
 *
 * `inspectLock` and `isProcessAlive` are pure enough to import and test
 * directly. Everything that matters about the wrapper, though, is a
 * property of real concurrent processes -- mutual exclusion, reclaim,
 * fail-open -- so those are exercised by spawning the real script, the
 * same way scripts/testdb-reap.test.ts covers the reaper's main().
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/chmodSync/readdirSync/rmSync/utimesSync, and mkdirSync without recursive for the lock; Bun has no equivalents
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import {
  inspectLock,
  isProcessAlive,
  nextTicket,
  resolveLimit,
  STALE_LOCK_MS,
  ticketsAhead,
  type LockOwner,
  type LockVerdict,
} from './gate-lock.ts';
import { parseJson } from './parseJson.ts';

// Narrows the verdict union so a reason can be asserted on directly.
const reclaimReason = (verdict: LockVerdict): string =>
  verdict.action === 'reclaim' ? verdict.reason : '';

const SCRIPT = path.join(import.meta.dir, 'gate-lock.ts');

const isAlwaysAlive = () => true;
const isNeverAlive = () => false;

async function until(what: string, isTrue: () => boolean): Promise<void> {
  const deadline = Date.now() + 45_000;
  while (!isTrue()) {
    if (Date.now() > deadline) throw new Error(`never happened: ${what}`);
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
}

function owner(pid: number): LockOwner {
  return { pid, label: 'some-worktree', startedAtMs: 0 };
}

describe('inspectLock', () => {
  test('waits on a fresh lock whose owner is alive', () => {
    expect(inspectLock(1000, owner(4242), isAlwaysAlive)).toEqual({
      action: 'wait',
    });
  });

  test('reclaims as soon as the owner process is gone, however fresh the lock', () => {
    const verdict = inspectLock(0, owner(4242), isNeverAlive);
    expect(reclaimReason(verdict)).toContain('4242');
  });

  test('reclaims a lock held past the staleness gate even while its owner lives', () => {
    const verdict = inspectLock(
      STALE_LOCK_MS + 1000,
      owner(4242),
      isAlwaysAlive
    );
    expect(reclaimReason(verdict)).toContain('staleness gate');
  });

  test('does not reclaim a lock held exactly at the staleness gate', () => {
    expect(inspectLock(STALE_LOCK_MS, owner(4242), isAlwaysAlive)).toEqual({
      action: 'wait',
    });
  });

  test('waits on a fresh lock with no owner file yet, rather than reclaiming the gap between mkdir and the owner write', () => {
    expect(inspectLock(5, null, isNeverAlive)).toEqual({ action: 'wait' });
  });

  test('falls back to the age gate for a lock with no readable owner', () => {
    expect(inspectLock(STALE_LOCK_MS + 1, null, isAlwaysAlive).action).toBe(
      'reclaim'
    );
  });

  test('accepts a custom staleness threshold', () => {
    expect(inspectLock(2000, owner(4242), isAlwaysAlive, 1000).action).toBe(
      'reclaim'
    );
  });
});

describe('isProcessAlive', () => {
  test('reports this very process as alive', () => {
    expect(isProcessAlive(process.pid)).toBe(true);
  });

  test('reports a process that has exited as gone', () => {
    // spawnSync has already reaped it by the time it returns, so this
    // pid is genuinely dead rather than merely unlikely to exist.
    const finished = Bun.spawnSync(['sh', '-c', 'exit 0']);
    expect(isProcessAlive(finished.pid)).toBe(false);
  });

  test('treats a nonsense pid as alive, because the age gate clears it and assuming dead would run two gates at once', () => {
    expect(isProcessAlive(0)).toBe(true);
    expect(isProcessAlive(NaN)).toBe(true);
  });
});

describe('the queue order', () => {
  test('numbers a ticket one past the highest present, ignoring names that are not tickets', () => {
    expect(nextTicket([], 42).name).toBe('1-42');
    expect(
      nextTicket(['9-1', '10-2', 'junk', '99-', '50-x', '9'.repeat(30)], 42)
        .name
    ).toBe('11-42');
  });

  test('puts two waiters that drew the same number in one agreed order', () => {
    const low = nextTicket(['4-1'], 100);
    const high = nextTicket(['4-1'], 200);
    const names = [low.name, high.name];
    expect(ticketsAhead(names, low)).toEqual([]);
    expect(ticketsAhead(names, high)).toEqual([low]);
  });

  test('orders by number, not by text', () => {
    const own = nextTicket(['10-1'], 5);
    expect(ticketsAhead(['10-1', '9-3', own.name], own)).toMatchObject([
      { order: 9 },
      { order: 10 },
    ]);
  });
});

describe('resolveLimit', () => {
  test('takes a positive whole number and falls back to one for anything else', () => {
    expect(resolveLimit('2')).toBe(2);
    for (const value of ['', '0', '-1', '1.5', 'many'])
      expect(resolveLimit(value)).toBe(1);
  });
});

/*
 * The wrapper end to end. Each case runs the real script as a subprocess
 * with GATE_LOCK_DIR pointed at a scratch directory, so no test ever
 * touches the repo's own `.git`.
 */
describe('the wrapper', () => {
  let scratch: string;
  let lockDirectory: string;
  let journal: string;
  let marker: string;

  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-lock-test-'));
    lockDirectory = path.join(scratch, 'pre-commit-gate.lock');
    journal = path.join(scratch, 'journal.txt');
    // Stands in for the gate's heavy step: brackets its own run in a
    // shared append-only journal, so overlap between two runs is
    // visible as an interleaving rather than having to be timed.
    marker = path.join(scratch, 'marker.ts');
    fs.writeFileSync(
      marker,
      [
        `import fs from 'node:fs'; // node-import:ignore: fs.appendFileSync; Bun has no append API`,
        `const journal = process.argv[2];`,
        `const sleepMs = Number(process.argv[4] ?? 300);`,
        `fs.appendFileSync(journal, \`start \${process.pid}\\n\`);`,
        `await new Promise(r => setTimeout(r, sleepMs));`,
        `fs.appendFileSync(journal, \`end \${process.pid}\\n\`);`,
        `process.exit(Number(process.argv[3] ?? 0));`,
      ].join('\n')
    );
  });

  afterEach(() => {
    fs.rmSync(scratch, { recursive: true, force: true });
  });

  async function invoke(
    arguments_: string[],
    environment: Record<string, string | undefined> = {}
  ): Promise<{ exitCode: number; stderr: string }> {
    const child = Bun.spawn(['bun', SCRIPT, '--', ...arguments_], {
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'pipe',
      env: { ...process.env, GATE_LOCK_DIR: lockDirectory, ...environment },
    });
    const [stderr, code] = await Promise.all([
      new Response(child.stderr).text(),
      child.exited,
    ]);
    return { exitCode: code, stderr };
  }

  const runMarker = (
    environment?: Record<string, string | undefined>,
    exitCode = 0,
    sleepMs?: number
  ) =>
    invoke(
      [
        'bun',
        marker,
        journal,
        String(exitCode),
        ...(sleepMs === undefined ? [] : [String(sleepMs)]),
      ],
      environment
    );

  const journalLines = () =>
    fs.readFileSync(journal, 'utf8').trim().split('\n');

  // The whole point of the ticket: three sessions committing at once.
  test('serializes three concurrent runs so their journals never interleave', async () => {
    const results = await Promise.all([runMarker(), runMarker(), runMarker()]);
    expect(results.map((r) => r.exitCode)).toEqual([0, 0, 0]);

    const lines = journalLines();
    expect(lines).toHaveLength(6);
    for (let index = 0; index < lines.length; index += 2) {
      const startLine = lines[index];
      const endLine = lines[index + 1];
      if (startLine === undefined || endLine === undefined) {
        throw new Error(`journal is missing a line at index ${index}`);
      }
      const [startWord, startPid] = startLine.split(' ', 2);
      const [endWord, endPid] = endLine.split(' ', 2);
      expect(startWord).toBe('start');
      expect(endWord).toBe('end');
      expect(endPid).toBe(startPid);
    }
  }, 30_000);

  test('says what it is waiting on instead of looking hung', async () => {
    const [first, second] = await Promise.all([runMarker(), runMarker()]);
    const notices = `${first.stderr}${second.stderr}`;
    expect(notices).toContain("'s test run");
    expect(notices).toContain('Nothing is hung');
    expect(notices).toContain('SKIP_GATE_LOCK=1');
  }, 30_000);

  test('releases the lock when the run finishes', async () => {
    await runMarker();
    expect(fs.existsSync(lockDirectory)).toBe(false);
  }, 30_000);

  test('propagates the wrapped command exit status', async () => {
    const result = await runMarker(undefined, 3);
    expect(result.exitCode).toBe(3);
  }, 30_000);

  // A lock a killed session left behind must never block a commit.
  test('reclaims a lock whose owner process is gone and runs anyway', async () => {
    const dead = Bun.spawnSync(['sh', '-c', 'exit 0']).pid;
    fs.mkdirSync(lockDirectory);
    fs.writeFileSync(
      path.join(lockDirectory, 'owner.json'),
      JSON.stringify({
        pid: dead,
        label: 'killed-session',
        startedAtMs: Date.now(),
      })
    );

    const result = await runMarker();
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain('reclaimed a stale lock');
    expect(journalLines()).toHaveLength(2);
  }, 30_000);

  // The age gate, proved without waiting five real minutes: a lock
  // whose owner file claims a live pid (this test process) but whose
  // directory mtime is old.
  test('reclaims a lock held past the staleness gate and runs anyway', async () => {
    fs.mkdirSync(lockDirectory);
    fs.writeFileSync(
      path.join(lockDirectory, 'owner.json'),
      JSON.stringify({
        pid: process.pid,
        label: 'wedged-session',
        startedAtMs: 0,
      })
    );
    const longAgo = new Date(Date.now() - (STALE_LOCK_MS + 60_000));
    fs.utimesSync(lockDirectory, longAgo, longAgo);

    const result = await runMarker();
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain('staleness gate');
    expect(journalLines()).toHaveLength(2);
  }, 30_000);

  test('runs without the lock when the lock directory cannot be created', async () => {
    // A regular file where the lock's parent directory should be:
    // nothing under it can ever be made.
    const blocker = path.join(scratch, 'not-a-directory');
    fs.writeFileSync(blocker, 'x');
    lockDirectory = path.join(blocker, 'pre-commit-gate.lock');

    const result = await runMarker();
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain('running without the lock');
    expect(journalLines()).toHaveLength(2);
  }, 30_000);

  test('skips the lock entirely under SKIP_GATE_LOCK, even while another session holds it', async () => {
    fs.mkdirSync(lockDirectory);
    fs.writeFileSync(
      path.join(lockDirectory, 'owner.json'),
      JSON.stringify({
        pid: process.pid,
        label: 'live-session',
        startedAtMs: Date.now(),
      })
    );

    const result = await runMarker({ SKIP_GATE_LOCK: '1' });
    expect(result.exitCode).toBe(0);
    expect(journalLines()).toHaveLength(2);
    expect(fs.existsSync(lockDirectory)).toBe(true); // the other session's lock is left alone
  }, 30_000);

  // The other half of the reclaim race: a run whose lock was taken away
  // mid-flight must not delete its successor's lock on the way out, or
  // a third session walks straight in alongside the second.
  test('leaves a successor lock alone when its own was reclaimed mid-run', async () => {
    const ownerFile = path.join(lockDirectory, 'owner.json');
    const running = runMarker();
    // Wait for the run to have fully taken the lock, owner file and
    // all, so what follows is a reclaim and not a torn acquire.
    while (!fs.existsSync(ownerFile))
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });

    fs.rmSync(lockDirectory, { recursive: true, force: true });
    fs.mkdirSync(lockDirectory);
    fs.writeFileSync(
      ownerFile,
      JSON.stringify({
        pid: process.pid,
        label: 'successor',
        startedAtMs: Date.now(),
      })
    );

    const finished = await running;
    expect(finished.exitCode).toBe(0);
    expect(fs.existsSync(lockDirectory)).toBe(true);
    expect(
      parseJson<{ label: string }>(fs.readFileSync(ownerFile, 'utf8')).label
    ).toBe('successor');
  }, 30_000);

  // Without this the staleness gate would be a run-time limit, and a
  // gate that legitimately ran past it would have its lock taken while
  // it was still working -- two gates at once, the thing this prevents.
  test('keeps the lock fresh while the wrapped command runs', async () => {
    // A plain setInterval (startHeartbeat's mechanism) carries no promise
    // of firing on schedule under event-loop backpressure, so a short
    // observation window can see zero ticks on a loaded machine (#1320).
    // Two things used to cap that window: a fixed 150ms sleep before the
    // one-shot assertion below, and the wrapped marker's own fixed 300ms
    // life, which erases the lock (and so the only thing to observe)
    // regardless of how patient the assertion is. Both are replaced with
    // a poll for the first observed mtime change -- the same shape as
    // the owner.json existsSync waits above, watching mtime instead of
    // existence -- against a marker deliberately kept alive twenty times
    // longer than one heartbeat tick, so the window itself stays
    // generous under load rather than being bounded by a short-lived
    // process.
    const MARKER_SLEEP_MS = 3000;
    const running = runMarker(
      { GATE_LOCK_HEARTBEAT_MS: '50' },
      0,
      MARKER_SLEEP_MS
    );
    while (!fs.existsSync(lockDirectory))
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
    const atStart = fs.statSync(lockDirectory).mtimeMs;
    const deadline = Date.now() + MARKER_SLEEP_MS + 2000;
    let laterMs = atStart;
    while (
      laterMs <= atStart &&
      fs.existsSync(lockDirectory) &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
      if (fs.existsSync(lockDirectory))
        laterMs = fs.statSync(lockDirectory).mtimeMs;
    }

    expect(laterMs).toBeGreaterThan(atStart);
    const finished = await running;
    expect(finished.exitCode).toBe(0);
  }, 30_000);

  // A Ctrl-C during the gate must not leave a lock for the staleness
  // gate to clear five minutes later.
  test('releases the lock when it is interrupted', async () => {
    const child = Bun.spawn(
      ['bun', SCRIPT, '--', 'bun', marker, journal, '0'],
      {
        stdin: 'ignore',
        stdout: 'ignore',
        stderr: 'ignore',
        env: { ...process.env, GATE_LOCK_DIR: lockDirectory },
      }
    );
    while (!fs.existsSync(path.join(lockDirectory, 'owner.json')))
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
    child.kill('SIGTERM');
    await child.exited;

    expect(fs.existsSync(lockDirectory)).toBe(false);
  }, 30_000);

  /*
   * The same claim as the test above, made where it used to be luck
   * (#1164). That one sends its signal the instant `owner.json` appears,
   * which is the first moment of the window between taking the lock and
   * spawning the wrapped command -- and until this ticket that window had
   * no signal handler in it at all, so the wrapper died under the default
   * action and left the lock standing. It failed about one run in three.
   *
   * `GATE_LOCK_PRE_SPAWN_DELAY_MS` widens that window to a second so the
   * signal lands inside it every time rather than sometimes. Against the
   * old script this fails on every run; against this one it passes on
   * every run, which is the difference the ticket is about.
   */
  test('releases the lock when it is interrupted before the command is even spawned', async () => {
    const child = Bun.spawn(
      ['bun', SCRIPT, '--', 'bun', marker, journal, '0'],
      {
        stdin: 'ignore',
        stdout: 'ignore',
        stderr: 'ignore',
        env: {
          ...process.env,
          GATE_LOCK_DIR: lockDirectory,
          GATE_LOCK_PRE_SPAWN_DELAY_MS: '1000',
        },
      }
    );
    while (!fs.existsSync(path.join(lockDirectory, 'owner.json')))
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
    child.kill('SIGTERM');
    await child.exited;

    expect(fs.existsSync(lockDirectory)).toBe(false);
    // And the wrapped command never ran: the journal a completed run
    // would have written is not there, so the release above happened in
    // the window this test is about rather than after a normal run.
    expect(fs.existsSync(journal)).toBe(false);
  }, 30_000);

  /*
   * A third window, narrower than the other two (#1195). `acquire()` is
   * `async`: even the synchronous path through `hasAcquired` still
   * resolves through a microtask, so `owner.json` can be on disk one
   * tick before `main()` gets to arm `releaseOnSignal`. #1164 armed the
   * handler after `await acquire(...)` returned rather than before it
   * was called, so that tick -- plus the handful of synchronous
   * statements up to `process.on()` -- was still unarmed. It reproduced
   * with a 50ms delay inserted there; `GATE_LOCK_POST_ACQUIRE_DELAY_MS`
   * makes that window a second wide on purpose. Against the #1164
   * script this fails on every run; against this one it passes on every
   * run, because the handler is now armed before `acquire()` is even
   * called.
   */
  test('releases the lock when it is interrupted before the acquiring session is even done acquiring', async () => {
    const child = Bun.spawn(
      ['bun', SCRIPT, '--', 'bun', marker, journal, '0'],
      {
        stdin: 'ignore',
        stdout: 'ignore',
        stderr: 'ignore',
        env: {
          ...process.env,
          GATE_LOCK_DIR: lockDirectory,
          GATE_LOCK_POST_ACQUIRE_DELAY_MS: '1000',
        },
      }
    );
    while (!fs.existsSync(path.join(lockDirectory, 'owner.json')))
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
    child.kill('SIGTERM');
    await child.exited;

    expect(fs.existsSync(lockDirectory)).toBe(false);
    expect(fs.existsSync(journal)).toBe(false);
  }, 30_000);

  /*
   * The queue (#4042). Every wait below is on a condition, never on a
   * fixed time, so a loaded machine makes these slower and not red. A
   * waiter counts as having arrived once its ticket is on disk.
   */
  const queued = () => fs.readdirSync(`${lockDirectory}.queue`);
  const ticketOf = (child: { pid: number }) =>
    fs.existsSync(`${lockDirectory}.queue`)
      ? queued().find((name) => name.endsWith(`-${child.pid}`))
      : undefined;

  // A holder that never queued, as one running an older copy of the
  // script is.
  function holdLock(): void {
    fs.mkdirSync(lockDirectory);
    fs.writeFileSync(
      path.join(lockDirectory, 'owner.json'),
      JSON.stringify({
        pid: process.pid,
        label: 'holder',
        startedAtMs: Date.now(),
      })
    );
  }
  const freeLock = () => fs.rmSync(lockDirectory, { recursive: true });

  function startRun(
    name: string,
    environment: Record<string, string> = {},
    script = 'echo "$0" >> "$1"'
  ) {
    return Bun.spawn(['bun', SCRIPT, '--', 'sh', '-c', script, name, journal], {
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'pipe',
      env: { ...process.env, GATE_LOCK_DIR: lockDirectory, ...environment },
    });
  }

  const started = () => (fs.existsSync(journal) ? journalLines() : []);
  const finish = (name: string) => fs.writeFileSync(`${journal}.${name}`, '');

  async function startWaiter(
    name: string,
    environment?: Record<string, string>
  ) {
    const child = startRun(name, environment);
    await until(`${name} has a ticket`, () => ticketOf(child) !== undefined);
    return child;
  }

  test('serves waiters in the order they arrived, and says how many are ahead', async () => {
    holdLock();
    const waiters = [];
    for (const name of ['first', 'second', 'third', 'fourth'])
      waiters.push(await startWaiter(name));
    freeLock();

    const codes = await Promise.all(waiters.map((child) => child.exited));
    expect(codes).toEqual([0, 0, 0, 0]);
    expect(journalLines()).toEqual(['first', 'second', 'third', 'fourth']);
    expect(queued()).toEqual([]);

    const notices = await Promise.all(
      waiters.map((child) => new Response(child.stderr).text())
    );
    expect(notices[0]).toContain('This push is next.');
    expect(notices[3]).toContain('3 ahead of this push in the queue.');
  }, 60_000);

  test('passes over a waiter that was killed', async () => {
    holdLock();
    const killed = await startWaiter('killed');
    const next = await startWaiter('next');
    killed.kill('SIGKILL');
    await killed.exited;

    await until(
      'the dead ticket is cleared while the lock is held',
      () => ticketOf(killed) === undefined
    );
    freeLock();
    expect(await next.exited).toBe(0);
    expect(journalLines()).toEqual(['next']);
  }, 60_000);

  test.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
    'a waiter interrupted by %s takes its own ticket with it',
    async (signal) => {
      holdLock();
      const child = await startWaiter('interrupted');
      child.kill(signal);
      expect(await child.exited).toBe(1);

      expect(queued()).toEqual([]);
      expect(fs.existsSync(lockDirectory)).toBe(true);
      expect(fs.existsSync(journal)).toBe(false);
    },
    60_000
  );

  // What a reused pid looks like: the ticket's process is alive (it is
  // this one) and will never take its turn.
  test('removes a ticket whose live process leaves a free lock untaken', async () => {
    fs.mkdirSync(`${lockDirectory}.queue`);
    fs.writeFileSync(
      path.join(`${lockDirectory}.queue`, `1-${process.pid}`),
      ''
    );
    const result = await runMarker({ GATE_LOCK_TURN_GRACE_MS: '200' });
    expect(result.exitCode).toBe(0);
    expect(queued()).toEqual([]);
  }, 60_000);

  test('takes the same place again when its ticket is removed under it', async () => {
    holdLock();
    const child = await startWaiter('evicted');
    const ticket = ticketOf(child) ?? '';
    fs.rmSync(path.join(`${lockDirectory}.queue`, ticket));
    await until('the ticket is back', () => ticketOf(child) === ticket);
    freeLock();
    expect(await child.exited).toBe(0);
  }, 60_000);

  test('waits for the lock without a queue when the queue cannot be created', async () => {
    fs.writeFileSync(`${lockDirectory}.queue`, 'not a directory');
    const results = await Promise.all([runMarker(), runMarker()]);
    expect(results.map((r) => r.exitCode)).toEqual([0, 0]);
    expect(results[0].stderr).toContain('without a place in the queue');
    expect(journalLines().map((line) => line.split(' ', 1)[0])).toEqual([
      'start',
      'end',
      'start',
      'end',
    ]);
  }, 60_000);

  test('waits for the lock without a queue when the queue breaks under it', async () => {
    holdLock();
    const child = await startWaiter('stranded');
    fs.chmodSync(`${lockDirectory}.queue`, 0);
    freeLock();
    const code = await child.exited;
    fs.chmodSync(`${lockDirectory}.queue`, 0o700);
    expect(code).toBe(0);
    expect(journalLines()).toEqual(['stranded']);
    expect(await new Response(child.stderr).text()).toContain(
      'without a place in the queue'
    );
  }, 60_000);

  test('grants two slots in order when the limit is two', async () => {
    const two = { GATE_LOCK_LIMIT: '2' };
    const untilReleased =
      'echo "$0" >> "$1"; while [ ! -e "$1.$0" ]; do sleep 0.05; done';

    const first = startRun('first', two, untilReleased);
    await until('first runs', () => started().length === 1);
    const second = startRun('second', two, untilReleased);
    await until('second runs beside it', () => started().length === 2);
    const third = await startWaiter('third', two);
    const fourth = await startWaiter('fourth', two);
    expect(started()).toEqual(['first', 'second']);

    finish('second');
    await Promise.all([second.exited, third.exited, fourth.exited]);
    expect(started()).toEqual(['first', 'second', 'third', 'fourth']);
    finish('first');
    expect(await first.exited).toBe(0);
  }, 60_000);

  test('refuses an empty command rather than silently succeeding', async () => {
    const result = await invoke([]);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('usage');
  }, 30_000);
});
