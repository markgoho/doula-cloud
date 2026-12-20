import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs'; // node-import:ignore: mkdtempSync and rmSync; Bun has no sync temp-directory API
import os from 'node:os'; // node-import:ignore: os.tmpdir; Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { parseJson } from './parseJson.ts';

/*
 * The entry points that moved from `main().catch(...)` to a top-level
 * `try`/`await` (#3737) still end a failed run with the exit code their
 * contract names. Each runs as the subprocess it is in production, with no
 * `git` on PATH or a payload it cannot read so that its body throws.
 */
const root = path.join(import.meta.dir, '..');
const hooks = path.join(root, '.claude', 'hooks');

let emptyBin: string;

beforeAll(() => {
  emptyBin = mkdtempSync(path.join(os.tmpdir(), 'entry-point-exit-'));
});

afterAll(() => {
  rmSync(emptyBin, { recursive: true, force: true });
});

async function run(
  script: string,
  stdin: string,
  environment: Record<string, string> = {}
) {
  const child = Bun.spawn([process.execPath, script], {
    cwd: root,
    env: { ...process.env, ...environment },
    stdin: new Response(stdin),
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 30_000,
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, exitCode, signalCode: child.signalCode };
}

const bash = (command: string) =>
  JSON.stringify({ tool_name: 'Bash', tool_input: { command } });

describe('a gate that cannot run fails closed with exit 2', () => {
  test('gate-worktree-edit', async () => {
    const result = await run(
      path.join(hooks, 'gate-worktree-edit.ts'),
      JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: '/x/y' },
      }),
      { PATH: emptyBin }
    );
    expect(result.exitCode).toBe(2);
    expect(parseJson<{ decision: string }>(result.stdout).decision).toBe(
      'block'
    );
  });

  test('gate-bash-write', async () => {
    const result = await run(
      path.join(hooks, 'gate-bash-write.ts'),
      bash('echo x > /tmp/entry-point-exit/file.ts'),
      { PATH: emptyBin }
    );
    expect(result.exitCode).toBe(2);
    expect(parseJson<{ decision: string }>(result.stdout).decision).toBe(
      'block'
    );
  });

  test('gate-worktree-remove', async () => {
    const result = await run(
      path.join(hooks, 'gate-worktree-remove.ts'),
      bash(`git worktree remove --force ${emptyBin}`),
      { PATH: emptyBin }
    );
    expect(result.exitCode).toBe(2);
    expect(parseJson<{ decision: string }>(result.stdout).decision).toBe(
      'block'
    );
  });
});

describe('a hook that fails open exits 0 without hanging', () => {
  test('gate-worktree-bash-shape on a payload that is not JSON', async () => {
    const result = await run(
      path.join(hooks, 'gate-worktree-bash-shape.ts'),
      'not json'
    );
    expect(result.signalCode).toBeNull();
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('');
  });
});

describe('a program that fails exits non-zero', () => {
  test('worktree-create on a payload that is not JSON', async () => {
    const result = await run(path.join(hooks, 'worktree-create.ts'), 'nope');
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('received non-JSON hook payload');
  });

  test('sync-practice-pages on a mode it does not know', async () => {
    const child = Bun.spawn(
      [process.execPath, 'scripts/sync-practice-pages.ts', 'nope'],
      { cwd: root, stdout: 'pipe', stderr: 'pipe', timeout: 30_000 }
    );
    expect(await child.exited).toBe(1);
    expect(child.signalCode).toBeNull();
  });

  test('sync-practice-pages when the database refuses the connection', async () => {
    const child = Bun.spawn(
      [process.execPath, 'scripts/sync-practice-pages.ts', 'bundle', 'unused'],
      {
        cwd: root,
        env: {
          ...process.env,
          DATABASE_URL: 'postgres://user:pass@127.0.0.1:1/db',
        },
        stdout: 'pipe',
        stderr: 'pipe',
        timeout: 30_000,
      }
    );
    expect(await child.exited).toBe(1);
    expect(child.signalCode).toBeNull();
  });
});
