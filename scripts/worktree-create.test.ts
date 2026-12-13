/**
 * `.claude/hooks/worktree-create.ts` -- a WorktreeCreate whose provisioning
 * fails must leave no worktree and no branch behind (#3192), and must never
 * touch a worktree that existed before the invocation.
 *
 * Like worktree-prune.test.ts, this gives the hook its own copy of the hook
 * files inside a disposable git repo: the hook resolves its root from where
 * it physically sits, and other sessions are using this repo's worktrees.
 * Provisioning is made to fail the way it does in the field, by claiming
 * every port offset.
 */
import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'; // node-import:ignore: cpSync/mkdirSync/mkdtempSync/realpathSync/rmSync and existsSync on a directory; Bun has no copy, mkdir, temp-dir, realpath or recursive-remove API
import { tmpdir } from 'node:os'; // node-import:ignore: tmpdir; Bun has no OS temp-dir API
import path from 'node:path'; // node-import:ignore: path.join/resolve; Bun has no path API
import { MAX_PORT_OFFSET } from '../app/e2e/ports.ts';

setDefaultTimeout(30_000);

const REPO_ROOT = path.resolve(import.meta.dir, '..');
const HOOK_FILES = [
  'worktree-create.ts',
  'worktree-provision.ts',
  'worktree-offsets.ts',
  'worktree-owner.ts',
  'worktree-root.ts',
  'sync-trunk.ts',
  'run.ts',
];

function git(cwd: string, args: string[]): string {
  const result = Bun.spawnSync(['git', '-C', cwd, ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (!result.success) {
    throw new Error(
      `git ${args.join(' ')} failed: ${result.stderr.toString()}`
    );
  }
  return result.stdout.toString().trim();
}

function makeFixture(): { root: string; cleanup: () => void } {
  const base = realpathSync(
    mkdtempSync(path.join(tmpdir(), 'worktree-create-test-'))
  );
  const root = path.join(base, 'fixture');
  git(base, ['init', '-q', root]);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['config', 'user.name', 'Test User']);
  git(root, ['symbolic-ref', 'HEAD', 'refs/heads/trunk']);
  writeFileSync(path.join(root, 'README.md'), 'hello\n');
  git(root, ['add', 'README.md']);
  git(root, ['commit', '-q', '-m', 'init']);

  mkdirSync(path.join(root, '.claude', 'hooks'), { recursive: true });
  for (const file of HOOK_FILES) {
    cpSync(
      path.join(REPO_ROOT, '.claude', 'hooks', file),
      path.join(root, '.claude', 'hooks', file)
    );
  }
  mkdirSync(path.join(root, 'app', 'e2e'), { recursive: true });
  cpSync(
    path.join(REPO_ROOT, 'app', 'e2e', 'ports.ts'),
    path.join(root, 'app', 'e2e', 'ports.ts')
  );

  return {
    root,
    cleanup: () => rmSync(base, { recursive: true, force: true }),
  };
}

/** Every offset the pool holds, held by a directory, so provisioning has none to hand out. */
function claimEveryOffset(root: string): void {
  for (let offset = 1; offset <= MAX_PORT_OFFSET; offset++) {
    const dir = path.join(root, '.claude', 'worktrees', `claimed-${offset}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, '.port-offset'), `${offset}\n`);
  }
}

function create(root: string, name: string) {
  const result = Bun.spawnSync(
    ['bun', path.join(root, '.claude', 'hooks', 'worktree-create.ts')],
    {
      cwd: root,
      stdin: Buffer.from(JSON.stringify({ name })),
      stdout: 'pipe',
      stderr: 'pipe',
    }
  );
  return { status: result.exitCode, stderr: result.stderr.toString() };
}

function branches(root: string): string[] {
  return git(root, ['branch', '--format=%(refname:short)'])
    .split('\n')
    .filter(Boolean);
}

describe('worktree-create (a failed spawn leaves nothing behind, #3192)', () => {
  test('provisioning that fails removes the worktree and the branch it just made', () => {
    const { root, cleanup } = makeFixture();
    try {
      claimEveryOffset(root);
      const worktreePath = path.join(root, '.claude', 'worktrees', 'agent-new');

      const result = create(root, 'agent-new');

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('no usable port offset');
      expect(existsSync(worktreePath)).toBe(false);
      expect(git(root, ['worktree', 'list', '--porcelain'])).not.toContain(
        worktreePath
      );
      expect(branches(root)).toEqual(['trunk']);
    } finally {
      cleanup();
    }
  });

  test('a worktree that existed before the invocation survives a provisioning failure', () => {
    const { root, cleanup } = makeFixture();
    try {
      const worktreePath = path.join(root, '.claude', 'worktrees', 'agent-old');
      git(root, ['worktree', 'add', '-q', worktreePath]);
      writeFileSync(path.join(worktreePath, 'work.txt'), 'uncommitted\n');
      claimEveryOffset(root);

      const result = create(root, 'agent-old');

      expect(result.status).toBe(1);
      expect(existsSync(path.join(worktreePath, 'work.txt'))).toBe(true);
      expect(git(root, ['worktree', 'list', '--porcelain'])).toContain(
        worktreePath
      );
      expect(branches(root)).toContain('agent-old');
    } finally {
      cleanup();
    }
  });

  test('a branch that existed before the invocation survives, though its new worktree does not', () => {
    const { root, cleanup } = makeFixture();
    try {
      git(root, ['branch', 'agent-kept']);
      claimEveryOffset(root);
      const worktreePath = path.join(
        root,
        '.claude',
        'worktrees',
        'agent-kept'
      );

      const result = create(root, 'agent-kept');

      expect(result.status).toBe(1);
      expect(existsSync(worktreePath)).toBe(false);
      expect(branches(root)).toContain('agent-kept');
    } finally {
      cleanup();
    }
  });
});
