import { describe, expect, test } from 'bun:test';
import { run, runOrThrow } from '../.claude/hooks/run.ts';

describe('run', () => {
  test('returns the output of a command that succeeds', () => {
    expect(run(['sh', '-c', 'echo out; echo err >&2'])).toEqual({
      ok: true,
      exitCode: 0,
      stdout: 'out\n',
      stderr: 'err\n',
    });
  });

  test('reports a non-zero exit without throwing', () => {
    const result = run(['sh', '-c', 'echo nope >&2; exit 3']);
    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(3);
    expect(result.stderr).toBe('nope\n');
  });

  test('reports a binary that cannot start without throwing', () => {
    const result = run(['/no/such/binary']);
    expect(result.ok).toBe(false);
    expect(result.exitCode).toBeNull();
    expect(result.stderr).toContain('ENOENT');
  });

  test('runs in cwd, with env, and feeds input on stdin', () => {
    const result = run(['sh', '-c', 'pwd; echo "$GREETING"; cat'], {
      cwd: '/',
      env: { ...process.env, GREETING: 'hello' },
      input: 'piped',
    });
    expect(result.stdout).toBe('/\nhello\npiped');
  });
});

describe('runOrThrow', () => {
  test('returns stdout of a command that succeeds', () => {
    expect(runOrThrow(['sh', '-c', 'echo out'])).toBe('out\n');
  });

  test('throws with the command, the exit code and stderr', () => {
    expect(() => runOrThrow(['sh', '-c', 'echo broken >&2; exit 2'])).toThrow(
      'sh -c echo broken >&2; exit 2 failed (exit 2): broken'
    );
  });

  test('throws for a binary that cannot start', () => {
    expect(() => runOrThrow(['/no/such/binary'])).toThrow(
      /\/no\/such\/binary failed \(exit null\): .*ENOENT/
    );
  });
});
