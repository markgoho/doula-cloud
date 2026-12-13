export type RunResult = {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
};

export type RunOptions = {
  cwd?: string;
  env?: Record<string, string | undefined>;
  input?: string;
};

export function run(argv: string[], options: RunOptions = {}): RunResult {
  try {
    const result = Bun.spawnSync(argv, {
      cwd: options.cwd,
      env: options.env,
      stdin:
        options.input === undefined ? 'ignore' : Buffer.from(options.input),
      stdout: 'pipe',
      stderr: 'pipe',
    });
    return {
      ok: result.success,
      exitCode: result.exitCode,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    };
  } catch (error) {
    return {
      ok: false,
      exitCode: null,
      stdout: '',
      stderr: error instanceof Error ? error.message : String(error),
    };
  }
}

export function runOrThrow(argv: string[], options: RunOptions = {}): string {
  const result = run(argv, options);
  if (!result.ok) {
    const stderr = result.stderr.trim();
    throw new Error(
      `${argv.join(' ')} failed (exit ${result.exitCode})${stderr ? `: ${stderr}` : ''}`
    );
  }
  return result.stdout;
}
