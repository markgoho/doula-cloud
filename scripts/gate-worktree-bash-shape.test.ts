/**
 * Refusals from `.claude/hooks/gate-worktree-bash-shape.ts` (#1678): in a
 * worktree-isolated session, each command shape the harness refuses as
 * "too complex to verify" is refused first, with a message that names the
 * form that passes. `gh pr create --fill` is refused everywhere.
 */
import { describe, expect, test } from 'bun:test';
import path from 'node:path'; // node-import:ignore: path.resolve; Bun has no path API
import { MESSAGES } from '../.claude/hooks/gate-worktree-bash-shape.ts';
import { parseJson } from './parseJson.ts';

const HOOK = path.resolve(
  import.meta.dir,
  '..',
  '.claude',
  'hooks',
  'gate-worktree-bash-shape.ts'
);
const WORKTREE = '/repo/.claude/worktrees/fix-1678-shapes';
const MAIN = '/repo';

async function invoke(
  command: string,
  cwd: string
): Promise<{ exitCode: number; reason: string | undefined }> {
  const child = Bun.spawn(['bun', HOOK], {
    stdin: Buffer.from(
      JSON.stringify({ tool_name: 'Bash', cwd, tool_input: { command } })
    ),
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const [stdout, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    child.exited,
  ]);
  const output: {
    hookSpecificOutput?: { permissionDecisionReason?: string };
  } = stdout.trim() ? parseJson(stdout) : {};
  return {
    exitCode,
    reason: output.hookSpecificOutput?.permissionDecisionReason,
  };
}

const SHAPES: [keyof typeof MESSAGES, string][] = [
  ['heredoc', "git commit -F - <<'EOF'\nA subject\nEOF"],
  ['heredoc', `git commit -m "$(cat <<'EOF'\nA subject\n\nIt's here.\nEOF\n)"`],
  ['heredoc', "python3 -I - <<'EOF'\nprint(1)\nEOF"],
  ['export', 'export DOCKER_HOST=$(podman machine inspect) && go test ./...'],
  ['export', 'export TZ=UTC; bun test'],
  ['jq', String.raw`gh pr view 12 --jq '"\(.number) \(.state)"'`],
  ['jq', "gh pr view 12 --json state,mergeStateStatus --jq '{s: .state}'"],
  ['git', 'git -C /repo/.claude/worktrees/other status'],
  ['git', 'cd /repo/.claude/worktrees/other && git status'],
  ['git', 'git --no-pager -C /repo/.claude/worktrees/other log'],
  ['git', 'git -c color.ui=never -C /repo/.claude/worktrees/other log'],
  ['title', `gh pr create --title "The Client's list" --body-file /tmp/b.md`],
  [
    'title',
    String.raw`gh -R o/r pr create -t 'The Client'\''s list' --body-file /tmp/b.md`,
  ],
  ['sleep', 'sleep 60; gh pr view 12 --json state'],
];

describe('gate-worktree-bash-shape', () => {
  describe('in a worktree-isolated session', () => {
    for (const [shape, command] of SHAPES) {
      test(`refuses ${shape}: ${command.split('\n', 1)[0]}`, async () => {
        const { exitCode, reason } = await invoke(command, WORKTREE);
        expect(exitCode).toBe(0);
        expect(reason).toContain(MESSAGES[shape]);
      });
    }

    test('names every shape a command has', async () => {
      const { reason } = await invoke(
        'export X=1; cd /tmp && git status',
        WORKTREE
      );
      expect(reason).toContain(MESSAGES.export);
      expect(reason).toContain(MESSAGES.git);
    });

    const PASSING = [
      'git commit -F /tmp/msg.txt',
      'TZ=UTC bun test',
      'gh pr view 12 --json state --jq \'.state + " " + .mergeStateStatus\'',
      'git status',
      'git commit -C HEAD',
      'echo $((1<<n))',
      'echo "$((1<<(n+1)))"',
      `gh pr create --title "Plain" --body "it's fine"`,
      'until gh pr view 12 --json state | grep -q MERGED; do sleep 60; done',
      // A shape named inside a quoted argument is text, not a shape.
      'git commit -m "explain why export X=1 and <<EOF are refused"',
      'grep -n "cd x && git -C y" docs/agents/worktree-flow.md',
      'cat <<<"a here-string is not a heredoc"',
      `gh pr comment 12 --body "tip: use --jq '{a: .b}' sparingly"`,
    ];
    for (const command of PASSING) {
      test(`allows ${command}`, async () => {
        const { exitCode, reason } = await invoke(command, WORKTREE);
        expect(exitCode).toBe(0);
        expect(reason).toBeUndefined();
      });
    }
  });

  describe('in the main checkout', () => {
    for (const [shape, command] of SHAPES) {
      test(`does not refuse ${shape}: ${command.split('\n', 1)[0]}`, async () => {
        const { exitCode, reason } = await invoke(command, MAIN);
        expect(exitCode).toBe(0);
        expect(reason).toBeUndefined();
      });
    }
  });

  test('a script fed by heredoc is told to run it from a file', async () => {
    const { reason } = await invoke(
      "python3 -I - <<'EOF'\nprint(1)\nEOF",
      WORKTREE
    );
    expect(reason).toContain(MESSAGES.heredoc);
    expect(reason).toContain('python3 -I <file>');
  });

  test('a shell variable, a command substitution and a non-git chain are not refused', async () => {
    for (const command of [
      'ls $S/report.json',
      'cat $(pwd)/report.json',
      'ls scripts && echo done',
      'ls scripts; echo done',
    ]) {
      const { reason } = await invoke(command, WORKTREE);
      expect({ command, reason }).toEqual({ command, reason: undefined });
    }
  });

  describe('gh pr create --fill', () => {
    for (const cwd of [WORKTREE, MAIN]) {
      for (const flag of ['--fill', '--fill-first', '-f']) {
        test(`is refused with ${flag} in ${cwd}`, async () => {
          const { reason } = await invoke(
            `gh pr create ${flag} --base trunk`,
            cwd
          );
          expect(reason).toContain(MESSAGES.fill);
          expect(reason).toContain('--body-file');
          expect(reason).toContain('unwrapped');
        });
      }
    }

    test('is refused with the repo named before, inside or after the command', async () => {
      for (const command of [
        'gh -R markgoho/doula-cloud pr create --fill',
        'gh --repo=markgoho/doula-cloud pr create --fill',
        'gh pr -R "markgoho/doula-cloud" create --fill',
        'gh pr create --repo markgoho/doula-cloud --fill',
      ]) {
        const { reason } = await invoke(command, MAIN);
        expect({ command, reason }).toEqual({
          command,
          reason: expect.stringContaining(MESSAGES.fill) as string,
        });
      }
    });

    test('gh pr create --body-file is allowed', async () => {
      const { reason } = await invoke(
        'gh pr create --title "x (#1)" --body-file /tmp/body.md',
        WORKTREE
      );
      expect(reason).toBeUndefined();
    });
  });

  test('fails open on a payload it cannot read', async () => {
    const child = Bun.spawn(['bun', HOOK], {
      stdin: Buffer.from('not json'),
      stdout: 'pipe',
      stderr: 'inherit',
    });
    const [stdout, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      child.exited,
    ]);
    expect(exitCode).toBe(0);
    expect(stdout).toBe('');
  });
});
