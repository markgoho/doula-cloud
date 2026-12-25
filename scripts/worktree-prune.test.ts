/**
 * `.claude/hooks/worktree-prune.ts` -- the cleanup pruner from
 * docs/agents/worktree-flow-reference.md. Covers #1058: a registered worktree whose
 * directory is gone (`rm -rf` instead of `git worktree remove`) used to
 * crash the whole run with an unhandled `execFileSync` failure the moment
 * `runGit` tried `git -C <that path> rev-parse HEAD`, taking the report
 * for every other worktree down with it.
 *
 * The pruner resolves its own root via `findMainCheckoutRoot(import.meta.dir)`
 * (worktree-root.ts), which asks `git worktree list` from wherever the
 * running copy of the script physically sits -- so testing this for real
 * means giving it its own copy of the hook files inside a disposable
 * git repo, not importing functions against this repo's own worktrees
 * (several other Claude Code sessions may be using those at the same
 * time). Each test builds a fresh throwaway repo with its own bare
 * "origin" remote (so `origin/trunk` resolves and `sweepOrphanBranches`'s
 * unguarded `branch --merged origin/trunk` call has something to look at)
 * and a copy of every file in HOOK_FILES.
 */
import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import {
  mkdtempSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'; // node-import:ignore: mkdtempSync/realpathSync/rmSync/utimesSync; Bun has no temp-dir, realpath, recursive-remove or utimes API
import { tmpdir } from 'node:os'; // node-import:ignore: tmpdir; Bun has no OS temp-dir API
import path from 'node:path'; // node-import:ignore: path.join/resolve; Bun has no path API
import { runOrThrow } from '../.claude/hooks/run.ts';

const REPO_ROOT = path.resolve(import.meta.dir, '..');
const HOOK_FILES = [
  'worktree-prune.ts',
  'sync-trunk.ts',
  'worktree-root.ts',
  'worktree-owner.ts',
  'run.ts',
];

function git(cwd: string, arguments_: string[]): string {
  return run('git', ['-C', cwd, ...arguments_]);
}

/**
Runs a command to completion and returns its trimmed stdout; throws on a non-zero exit.
*/
function run(command: string, arguments_: string[]): string {
  return runOrThrow([command, ...arguments_]).trim();
}

/**
A disposable repo with its own origin remote and its own copy of the hook files.
*/
function makeFixture(): { root: string; cleanup: () => void } {
  const prefix = path.join(tmpdir(), 'worktree-prune-test-');
  const base = realpathSync(mkdtempSync(prefix));
  const origin = path.join(base, 'origin.git');
  const root = path.join(base, 'fixture');
  git(base, ['init', '--bare', '-q', origin]);
  git(base, ['init', '-q', root]);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['config', 'user.name', 'Test User']);
  git(root, ['symbolic-ref', 'HEAD', 'refs/heads/trunk']);
  run('sh', [
    '-c',
    `echo hello > ${JSON.stringify(path.join(root, 'README.md'))}`,
  ]);
  // The owner marker is ignored in the real repo; the fixture needs the
  // same, or the marker alone makes every owned worktree read as dirty.
  writeFileSync(
    path.join(root, '.gitignore'),
    '.worktree-owner.json\n.port-offset\n'
  );
  git(root, ['add', 'README.md', '.gitignore']);
  git(root, ['commit', '-q', '-m', 'init']);
  git(root, ['remote', 'add', 'origin', origin]);
  git(root, ['push', '-q', '-u', 'origin', 'trunk']);

  run('mkdir', ['-p', path.join(root, '.claude', 'hooks')]);
  for (const file of HOOK_FILES) {
    run('cp', [
      path.join(REPO_ROOT, '.claude', 'hooks', file),
      path.join(root, '.claude', 'hooks', file),
    ]);
  }

  return {
    root,
    cleanup: () => rmSync(base, { recursive: true, force: true }),
  };
}

function addWorktree(root: string, name: string, branch: string): string {
  const worktreePath = path.join(root, '.claude', 'worktrees', name);
  git(root, ['worktree', 'add', '-q', worktreePath, '-b', branch]);
  return worktreePath;
}

/*
 * Every test here runs about thirty real processes -- the fixture's git
 * commands, then a `bun` child that runs git, `du`, `ps` and `gh` per
 * worktree -- and the header says why they cannot be faked. No single one
 * of them is slow; the cost is the count, plus whatever is still cold the
 * first time the job runs them. In the `scripts` job of seven green CI runs
 * on 2026-10-25, every test but the first in this file took 83-342ms, and
 * the first took 264-1593ms. Trunk run 40210681105 then saw the first take
 * more than 5000ms -- bun's default timeout -- with its child still running,
 * so bun killed it (#1978). On a busy Mac with other sessions running, 720
 * local runs (the file 20 times over, twice alone and twice beside the
 * whole `scripts` suite) took 0.42-2.87s per test: the 5s default was thin
 * there too.
 *
 * The bound is six times that worst observed run, rounded up: 30s. It only
 * stops a stalled runner from failing a correct test; nothing here asserts
 * speed, and a test that truly hangs still fails, both here and at the
 * job's own 5-minute cap. `setDefaultTimeout` holds for this file only:
 * the next file `bun test scripts/` loads is back on bun's 5s default.
 */
setDefaultTimeout(30_000);

function makeStale(worktreePath: string): void {
  rmSync(worktreePath, { recursive: true, force: true });
}

/*
 * Inherits stderr (like scripts/testdb-reap.test.ts and
 * scripts/gate-bash-write.test.ts) so a genuine crash's real error text
 * surfaces in the test runner's own output instead of being swallowed --
 * the whole point of this fix is that a crash should never go
 * unexplained.
 */
async function invoke(
  root: string,
  ...flags: ['--dry-run'] | ['--merged'] | ['--release', string]
): Promise<{ exitCode: number; stdout: string }> {
  const child = Bun.spawn(
    ['bun', path.join(root, '.claude', 'hooks', 'worktree-prune.ts'), ...flags],
    {
      cwd: root,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'inherit',
    }
  );
  const [stdout, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    child.exited,
  ]);
  return { exitCode, stdout };
}

describe('worktree-prune (stale registration, #1058)', () => {
  test('--dry-run reports a stale worktree instead of crashing, and still reports a healthy one', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const healthy = addWorktree(root, 'healthy-wt', 'healthy-branch');
      const stale = addWorktree(root, 'stale-wt', 'stale-branch');
      makeStale(stale);

      const { exitCode, stdout } = await invoke(root, '--dry-run');

      expect(exitCode).toBe(0);
      expect(stdout).toContain(`${stale}  branch=stale-branch  STALE`);
      expect(stdout).toContain(healthy);
      expect(stdout).not.toContain('spawnSync');
    } finally {
      cleanup();
    }
  });

  test('--merged clears the stale registration without the caller running `git worktree prune` by hand', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const stale = addWorktree(root, 'stale-wt', 'stale-branch');
      makeStale(stale);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(stdout).toContain(`${stale}  branch=stale-branch  STALE`);

      const remaining = git(root, ['worktree', 'list', '--porcelain']);
      expect(remaining).not.toContain(stale);
    } finally {
      cleanup();
    }
  });

  test('a worktree whose directory exists is never treated as stale', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const healthy = addWorktree(root, 'healthy-wt', 'healthy-branch');

      const { exitCode, stdout } = await invoke(root, '--dry-run');

      expect(exitCode).toBe(0);
      expect(stdout).toContain(healthy);
      expect(stdout).not.toContain('STALE');
    } finally {
      cleanup();
    }
  });
});

/*
 * #1212: a worktree whose agent is mid-run and has not reached its first
 * commit is clean, has no commits of its own, and -- if the agent spent
 * the last half hour editing files below the worktree root, reading, or
 * watching CI -- has none of `wasRecentlyTouched`'s three mtimes moving. By
 * every branch-and-tree signal it is an abandoned spawn, and `--merged`
 * used to remove it: a branch with no commits sits at trunk's tip, so
 * `git branch --merged origin/trunk` listed it as landed.
 *
 * The only signal that tells the two apart is whether the Claude Code
 * process that provisioned the worktree is still running, which
 * worktree-owner.ts records in `.worktree-owner.json`.
 */

/**
Backdates every mtime `wasRecentlyTouched` reads, so the 30-minute quiet window has passed.
*/
function makeQuiet(worktreePath: string, hours = 2): void {
  const old = new Date(Date.now() - hours * 60 * 60 * 1000);
  const gitDirectory = git(worktreePath, ['rev-parse', '--absolute-git-dir']);
  for (const target of [
    worktreePath,
    gitDirectory,
    path.join(gitDirectory, 'index'),
  ]) {
    utimesSync(target, old, old);
  }
}

function startedAt(pid: number): string {
  return run('ps', ['-p', String(pid), '-o', 'lstart=']);
}

/**
A pid that existed a moment ago and has exited since.
*/
function deadPid(): number {
  return Bun.spawnSync(['true']).pid;
}

const LONG_AGO = 'Thu Jan  1 00:00:00 1970';

function writeOwner(
  worktreePath: string,
  pid: number,
  processStartedAt: string
): void {
  writeFileSync(
    path.join(worktreePath, '.worktree-owner.json'),
    JSON.stringify({ pid, processStartedAt, sessionId: 'test-session' })
  );
}

function isRegistered(root: string, worktreePath: string): boolean {
  return git(root, ['worktree', 'list', '--porcelain']).includes(worktreePath);
}

describe('worktree-prune (a live agent with no commits yet, #1212)', () => {
  test('a provisioned worktree (it has an offset) with no commits and no owner record is not removed on "no commits of its own" alone', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const agent = addWorktree(root, 'agent-live', 'agent-live');
      writeFileSync(path.join(agent, '.port-offset'), '1\n');
      makeQuiet(agent);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, agent)).toBe(true);
      expect(stdout).toContain(`skip (not merged into trunk): ${agent}`);
    } finally {
      cleanup();
    }
  });

  test('a worktree whose owning process is still running is never removed, and the report names the owner', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const agent = addWorktree(root, 'agent-live', 'agent-live');
      writeOwner(agent, process.pid, startedAt(process.pid));
      makeQuiet(agent);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, agent)).toBe(true);
      expect(stdout).toContain(
        `skip (owner alive(pid ${process.pid}, session test-session)): ${agent}`
      );
    } finally {
      cleanup();
    }
  });

  test('a recycled pid (running, but started at a different time) reads as the owner being gone', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const agent = addWorktree(root, 'agent-gone', 'agent-gone');
      writeOwner(agent, process.pid, LONG_AGO);
      makeQuiet(agent);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, agent)).toBe(false);
      expect(stdout).toContain(`removed: ${agent}`);
    } finally {
      cleanup();
    }
  });

  test('a clean worktree with no commits whose owner is provably gone is reclaimed -- nothing on it can be lost', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const agent = addWorktree(root, 'agent-gone', 'agent-gone');
      writeOwner(agent, deadPid(), LONG_AGO);
      makeQuiet(agent);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, agent)).toBe(false);
      expect(stdout).toContain(`removed: ${agent}`);
    } finally {
      cleanup();
    }
  });

  test('a dirty worktree is never removed, even when its owner is gone', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const agent = addWorktree(root, 'agent-dirty', 'agent-dirty');
      writeOwner(agent, deadPid(), LONG_AGO);
      writeFileSync(path.join(agent, 'work.txt'), 'uncommitted\n');
      makeQuiet(agent);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, agent)).toBe(true);
      expect(stdout).toContain(`skip (dirty): ${agent}`);
    } finally {
      cleanup();
    }
  });

  test('--dry-run shows each worktree owner, so a session hunting for slots can tell live from abandoned', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const live = addWorktree(root, 'agent-live', 'agent-live');
      writeOwner(live, process.pid, startedAt(process.pid));
      const gone = addWorktree(root, 'agent-gone', 'agent-gone');
      writeOwner(gone, deadPid(), LONG_AGO);
      const unknown = addWorktree(root, 'agent-unknown', 'agent-unknown');

      const { exitCode, stdout } = await invoke(root, '--dry-run');

      expect(exitCode).toBe(0);
      const lineFor = (wt: string) =>
        stdout.split('\n').find((line) => line.startsWith(`${wt}  `)) ?? '';
      expect(lineFor(live)).toContain(
        `owner=alive(pid ${process.pid}, session test-session)`
      );
      expect(lineFor(gone)).toContain('owner=gone(pid ');
      expect(lineFor(unknown)).toContain('owner=unknown');
    } finally {
      cleanup();
    }
  });
});

/*
 * #3192: a failed spawn used to leave a worktree with no `.port-offset`, no
 * owner record, no commits and a clean tree. Nothing was ever provisioned in
 * it, so `--merged` collects it -- but only when every one of those holds.
 */
function hasBranch(root: string, branch: string): boolean {
  return git(root, ['branch', '--list', branch]).length > 0;
}

describe('worktree-prune (an unprovisioned stub, #3192)', () => {
  test('--merged removes a stub and its branch', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const stub = addWorktree(root, 'agent-stub', 'agent-stub');
      makeQuiet(stub);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, stub)).toBe(false);
      expect(hasBranch(root, 'agent-stub')).toBe(false);
      expect(stdout).toContain(`removed stub: ${stub}`);
    } finally {
      cleanup();
    }
  });

  test('--dry-run labels a stub reclaimable and removes nothing', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const stub = addWorktree(root, 'agent-stub', 'agent-stub');
      const provisioned = addWorktree(
        root,
        'agent-provisioned',
        'agent-provisioned'
      );
      writeFileSync(path.join(provisioned, '.port-offset'), '1\n');
      makeQuiet(stub);
      makeQuiet(provisioned);

      const { exitCode, stdout } = await invoke(root, '--dry-run');

      expect(exitCode).toBe(0);
      const lineFor = (wt: string) =>
        stdout.split('\n').find((line) => line.startsWith(`${wt}  `)) ?? '';
      expect(lineFor(stub)).toContain('reclaimable=unprovisioned stub');
      expect(lineFor(provisioned)).not.toContain('reclaimable');
      expect(isRegistered(root, stub)).toBe(true);
    } finally {
      cleanup();
    }
  });

  test('a stub younger than the age threshold is left alone', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const stub = addWorktree(root, 'agent-new', 'agent-new');

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, stub)).toBe(true);
      expect(stdout).not.toContain('removed stub');
    } finally {
      cleanup();
    }
  });

  test('a worktree with a port offset is not a stub', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const wt = addWorktree(root, 'agent-offset', 'agent-offset');
      writeFileSync(path.join(wt, '.port-offset'), '3\n');
      makeQuiet(wt);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, wt)).toBe(true);
      expect(stdout).not.toContain('removed stub');
    } finally {
      cleanup();
    }
  });

  test('a worktree with an owner record is not a stub, even when its owner is alive', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const wt = addWorktree(root, 'agent-owned', 'agent-owned');
      writeOwner(wt, process.pid, startedAt(process.pid));
      makeQuiet(wt);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, wt)).toBe(true);
      expect(stdout).not.toContain('removed stub');
    } finally {
      cleanup();
    }
  });

  test('a dirty worktree is not a stub', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const wt = addWorktree(root, 'agent-dirty-stub', 'agent-dirty-stub');
      writeFileSync(path.join(wt, 'work.txt'), 'uncommitted\n');
      makeQuiet(wt);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, wt)).toBe(true);
      expect(stdout).toContain(`skip (dirty): ${wt}`);
    } finally {
      cleanup();
    }
  });

  test('a worktree with a commit ahead of trunk is not a stub', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const wt = addWorktree(root, 'agent-ahead', 'agent-ahead');
      writeFileSync(path.join(wt, 'work.txt'), 'committed\n');
      git(wt, ['add', 'work.txt']);
      git(wt, ['commit', '-q', '-m', 'work']);
      makeQuiet(wt);

      const { exitCode, stdout } = await invoke(root, '--merged');

      expect(exitCode).toBe(0);
      expect(isRegistered(root, wt)).toBe(true);
      expect(hasBranch(root, 'agent-ahead')).toBe(true);
      expect(stdout).not.toContain('removed stub');
    } finally {
      cleanup();
    }
  });
});

async function expectRefused(root: string, target: string): Promise<void> {
  const { exitCode } = await invoke(root, '--release', target);
  expect(exitCode).toBe(1);
}

/*
 * #1340: a `research/*` map branch or a `prototype/*` spike never merges, so
 * its worktree held a port offset forever. The worktree goes and the branch
 * stays, by age (`--merged`) or at once (`--release`).
 */
describe('worktree-prune (a branch that will never merge, #1340)', () => {
  const EIGHT_DAYS = 8 * 24;

  function addSpike(
    root: string,
    pid: number,
    started = LONG_AGO,
    hours = EIGHT_DAYS
  ): string {
    const spike = addWorktree(root, 'spike', 'prototype/1-spike');
    writeFileSync(path.join(spike, '.port-offset'), '1\n');
    writeOwner(spike, pid, started);
    writeFileSync(path.join(spike, 'spike.txt'), 'kept\n');
    git(spike, ['add', 'spike.txt']);
    git(spike, ['commit', '-q', '-m', 'spike']);
    makeQuiet(spike, hours);
    return spike;
  }

  test('--merged releases one that is quiet for a week with its owner gone, and keeps the branch', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const spike = addSpike(root, deadPid());
      const tip = git(root, ['rev-parse', 'prototype/1-spike']);

      const report = await invoke(root, '--dry-run');
      expect(report.stdout).toContain('reclaimable=branch kept');
      expect(isRegistered(root, spike)).toBe(true);

      // The report itself must not restart the wait.
      const { exitCode, stdout } = await invoke(root, '--merged');
      expect(exitCode).toBe(0);
      expect(stdout).toContain(`released: ${spike}`);
      expect(isRegistered(root, spike)).toBe(false);
      expect(git(root, ['rev-parse', 'prototype/1-spike'])).toBe(tip);
    } finally {
      cleanup();
    }
  });

  test('--merged leaves one that was touched this week', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const spike = addSpike(root, deadPid(), LONG_AGO, 24);
      const { stdout } = await invoke(root, '--merged');
      expect(stdout).toContain(`skip (not merged into trunk): ${spike}`);
      expect(isRegistered(root, spike)).toBe(true);
    } finally {
      cleanup();
    }
  });

  test('neither form releases one whose owner is still running', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const spike = addSpike(root, process.pid, startedAt(process.pid));
      const { stdout } = await invoke(root, '--merged');
      expect(stdout).toContain('skip (owner alive');
      const { exitCode } = await invoke(root, '--release', spike);
      expect(exitCode).toBe(1);
      expect(isRegistered(root, spike)).toBe(true);
    } finally {
      cleanup();
    }
  });

  test('--release takes one at once and keeps the branch', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const spike = addSpike(root, deadPid(), LONG_AGO, 0);
      const { exitCode, stdout } = await invoke(root, '--release', spike);
      expect(exitCode).toBe(0);
      expect(stdout).toContain(`released: ${spike}`);
      expect(isRegistered(root, spike)).toBe(false);
      expect(hasBranch(root, 'prototype/1-spike')).toBe(true);
    } finally {
      cleanup();
    }
  });

  test('--release refuses uncommitted work, a detached HEAD, a lock and a path that is no worktree', async () => {
    const { root, cleanup } = makeFixture();
    try {
      const spike = addSpike(root, deadPid());
      writeFileSync(path.join(spike, 'more.txt'), 'not committed\n');
      await expectRefused(root, spike);
      rmSync(path.join(spike, 'more.txt'));

      git(root, ['worktree', 'lock', spike]);
      await expectRefused(root, spike);
      git(root, ['worktree', 'unlock', spike]);

      git(spike, ['checkout', '-q', '--detach']);
      await expectRefused(root, spike);
      expect(isRegistered(root, spike)).toBe(true);

      await expectRefused(root, root);
    } finally {
      cleanup();
    }
  });
});
