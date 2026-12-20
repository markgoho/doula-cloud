/**
 * `.claude/hooks/gate-worktree-remove.ts` -- the PreToolUse gate on a
 * Bash `git worktree remove` (#1212). On 2026-09-10 an orchestrating
 * session short of port offsets ran `git worktree remove --force` on a
 * worktree that looked abandoned by every branch-and-tree signal, and
 * destroyed a live agent's uncommitted work. The pruner cannot guard that
 * path; only a gate on the command can.
 *
 * Each test builds a throwaway repo with one worktree, writes the owner
 * marker worktree-owner.ts would have written, and feeds the hook the
 * same stdin payload Claude Code sends. `CLAUDE_PID` in the hook's env is
 * "this session"; a `sleep` child stands in for another session's live
 * Claude Code process.
 */
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'; // node-import:ignore: mkdtempSync/realpathSync/rmSync, which Bun has no API for
import { tmpdir } from 'node:os'; // node-import:ignore: os.tmpdir; Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join/resolve; Bun has no path API
import { parseJson } from './parseJson.ts';

const REPO_ROOT = path.resolve(import.meta.dir, '..');
const HOOK = path.join(
  REPO_ROOT,
  '.claude',
  'hooks',
  'gate-worktree-remove.ts'
);

const otherSession = Bun.spawn(['sleep', '300'], {
  stdin: 'ignore',
  stdout: 'ignore',
  stderr: 'ignore',
});
afterAll(() => {
  otherSession.kill();
});

function run(command: string[]): string {
  const result = Bun.spawnSync(command, { stderr: 'inherit' });
  if (!result.success) {
    throw new Error(`${command[0]} exited ${result.exitCode}`);
  }
  return result.stdout.toString().trim();
}

function git(cwd: string, arguments_: string[]): string {
  return run(['git', '-C', cwd, ...arguments_]);
}

function startedAt(pid: number): string {
  return run(['ps', '-p', String(pid), '-o', 'lstart=']);
}

function makeFixture(): {
  root: string;
  worktree: string;
  cleanup: () => void;
} {
  const temporary = mkdtempSync(
    path.join(tmpdir(), 'gate-worktree-remove-test-')
  );
  const base = realpathSync(temporary);
  const root = path.join(base, 'repo');
  git(base, ['init', '-q', root]);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['config', 'user.name', 'Test User']);
  writeFileSync(path.join(root, '.gitignore'), '.worktree-owner.json\n');
  git(root, ['add', '.gitignore']);
  git(root, ['commit', '-q', '-m', 'init']);
  const worktree = path.join(root, '.claude', 'worktrees', 'agent-x');
  git(root, ['worktree', 'add', '-q', worktree, '-b', 'agent-x']);
  return {
    root,
    worktree,
    cleanup: () => rmSync(base, { recursive: true, force: true }),
  };
}

function writeOwner(
  worktree: string,
  pid: number,
  processStartedAt: string
): void {
  writeFileSync(
    path.join(worktree, '.worktree-owner.json'),
    JSON.stringify({ pid, processStartedAt, sessionId: 'other-session' })
  );
}

async function invoke(
  command: string,
  cwd: string
): Promise<{ exitCode: number; stdout: string }> {
  const child = Bun.spawn(['bun', HOOK], {
    stdin: Buffer.from(
      JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd })
    ),
    stdout: 'pipe',
    stderr: 'inherit',
    env: { ...process.env, CLAUDE_PID: String(process.pid) },
  });
  const [stdout, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    child.exited,
  ]);
  return { exitCode, stdout };
}

const otherPid = () => otherSession.pid;

describe('gate-worktree-remove', () => {
  test('blocks removing a clean worktree another live session owns, --force or not', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeOwner(worktree, otherPid(), startedAt(otherPid()));
      for (const command of [
        `git worktree remove ${worktree}`,
        `git worktree remove --force ${worktree}`,
      ]) {
        const { exitCode, stdout } = await invoke(command, root);
        expect(exitCode).toBe(2);
        const reason = parseJson<{ reason: string }>(stdout).reason;
        expect(reason).toContain(`pid ${otherPid()}`);
        expect(reason).toContain('ALLOW_LIVE_WORKTREE_REMOVE=1');
      }
    } finally {
      cleanup();
    }
  });

  test('resolves a relative path against the command cwd', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeOwner(worktree, otherPid(), startedAt(otherPid()));
      const { exitCode } = await invoke(
        'git worktree remove -f .claude/worktrees/agent-x',
        root
      );
      expect(exitCode).toBe(2);
    } finally {
      cleanup();
    }
  });

  test('finds the removal inside a subshell, in quotes, or under git -C', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeOwner(worktree, otherPid(), startedAt(otherPid()));
      for (const command of [
        `(cd ${root} && git worktree remove --force .claude/worktrees/agent-x)`,
        `git worktree remove "${worktree}"`,
        `git -C ${root} worktree remove .claude/worktrees/agent-x`,
      ]) {
        const { exitCode } = await invoke(command, path.dirname(root));
        expect(exitCode).toBe(2);
      }
    } finally {
      cleanup();
    }
  });

  test('the override counts only on the removing command itself', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeOwner(worktree, otherPid(), startedAt(otherPid()));
      const { exitCode } = await invoke(
        `echo ALLOW_LIVE_WORKTREE_REMOVE=1; git worktree remove ${worktree}`,
        root
      );
      expect(exitCode).toBe(2);
    } finally {
      cleanup();
    }
  });

  test('allows this session to remove a worktree it owns', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeOwner(worktree, process.pid, startedAt(process.pid));
      const { exitCode } = await invoke(
        `git worktree remove ${worktree}`,
        root
      );
      expect(exitCode).toBe(0);
    } finally {
      cleanup();
    }
  });

  test('allows removing a clean worktree whose owner is gone', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeOwner(
        worktree,
        Bun.spawnSync(['true']).pid,
        'Thu Jan  1 00:00:00 1970'
      );
      const { exitCode } = await invoke(
        `git worktree remove --force ${worktree}`,
        root
      );
      expect(exitCode).toBe(0);
    } finally {
      cleanup();
    }
  });

  test('blocks --force on a worktree holding uncommitted changes, whoever owns it', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeOwner(
        worktree,
        Bun.spawnSync(['true']).pid,
        'Thu Jan  1 00:00:00 1970'
      );
      writeFileSync(path.join(worktree, 'work.txt'), 'uncommitted\n');
      const { exitCode, stdout } = await invoke(
        `git worktree remove --force ${worktree}`,
        root
      );
      expect(exitCode).toBe(2);
      expect(parseJson<{ reason: string }>(stdout).reason).toContain(
        'uncommitted changes'
      );
    } finally {
      cleanup();
    }
  });

  test('leaves a dirty worktree without --force to git, which refuses it itself', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeFileSync(path.join(worktree, 'work.txt'), 'uncommitted\n');
      const { exitCode } = await invoke(
        `git worktree remove ${worktree}`,
        root
      );
      expect(exitCode).toBe(0);
    } finally {
      cleanup();
    }
  });

  test('the override lets a deliberate removal through', async () => {
    const { root, worktree, cleanup } = makeFixture();
    try {
      writeOwner(worktree, otherPid(), startedAt(otherPid()));
      writeFileSync(path.join(worktree, 'work.txt'), 'uncommitted\n');
      const { exitCode } = await invoke(
        `ALLOW_LIVE_WORKTREE_REMOVE=1 git worktree remove --force ${worktree}`,
        root
      );
      expect(exitCode).toBe(0);
    } finally {
      cleanup();
    }
  });

  test('ignores commands that remove no worktree', async () => {
    const { root, cleanup } = makeFixture();
    try {
      for (const command of [
        'git worktree list',
        'git status',
        'echo worktree remove',
      ]) {
        const { exitCode } = await invoke(command, root);
        expect(exitCode).toBe(0);
      }
    } finally {
      cleanup();
    }
  });
});
