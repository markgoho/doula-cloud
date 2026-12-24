/**
 * The waiting helper under `dev:full` and the e2e stack (app/e2e/stackStep.ts,
 * #4126): progress keeps a step alive, silence and the ceiling end it, and
 * what it prints names the step. Time is a clock the test moves; nothing here
 * waits for real seconds.
 */

import { describe, expect, test } from 'bun:test';
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import {
  isGroupSignaled,
  mustRun,
  runStep,
  stackLimits,
  StackStepError,
  untilReady,
  type StepLimits,
  type StepTimer,
  type StepWatch,
} from '../app/e2e/stackStep.ts';

// Jumps to the earliest sleeper once everything else has run.
function fakeTimer(): StepTimer {
  let now = 0;
  const sleepers: { at: number; wake: () => void }[] = [];
  return {
    now: () => now,
    sleep: (ms) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      sleepers.push({ at: now + ms, wake: resolve });
      setImmediate(() => {
        sleepers.sort((a, b) => a.at - b.at);
        const next = sleepers.shift();
        now = Math.max(now, next?.at ?? now);
        next?.wake();
      });
      return promise;
    },
  };
}

const NAME = 'applying the migrations';
const LIMITS = { stallMs: 60_000, ceilingMs: 1_000_000 };

function run<T>(
  work: (watch: StepWatch) => Promise<T>,
  limits: Partial<StepLimits> = {}
) {
  const lines: string[] = [];
  const result = runStep(
    NAME,
    { ...LIMITS, ...limits },
    () => 'Then try again: bun run --cwd app dev:full',
    work,
    fakeTimer(),
    (line) => {
      lines.push(line);
    }
  );
  return { result, lines };
}

async function failure(result: Promise<unknown>): Promise<StackStepError> {
  try {
    await result;
  } catch (error) {
    if (error instanceof StackStepError) return error;
    throw error;
  }
  throw new Error('the step did not fail');
}

async function failureText(result: Promise<unknown>): Promise<string> {
  const { message } = await failure(result);
  return message;
}

const forever = ({ signal, sleep }: StepWatch, everyTurn: () => void) =>
  (async () => {
    while (!signal.aborted) {
      everyTurn();
      await sleep(1000);
    }
  })();

describe('a step', () => {
  test('that finishes quickly returns its result and prints nothing', async () => {
    const { result, lines } = run(async ({ sleep }) => {
      await sleep(9000);
      return 'done';
    });
    expect(await result).toBe('done');
    expect(lines).toEqual([]);
  });

  test('that keeps showing something new outlives the stall limit', async () => {
    const { result } = run(async ({ seen, sleep }) => {
      for (let turn = 0; turn < 10; turn++) {
        await sleep(LIMITS.stallMs - 5000);
        seen(`migration ${turn}`);
      }
      return 'done';
    });
    expect(await result).toBe('done');
  });

  test('that shows nothing new is ended, and is told to stop', async () => {
    let stopped: AbortSignal | undefined;
    const { result } = run((watch) => {
      stopped = watch.signal;
      return forever(watch, () => watch.seen('OK 00001\nOK 00002\n'));
    });
    const error = await failure(result);
    expect(error.message).toBe(
      [
        'stack: gave up applying the migrations after 60s. Nothing changed for 60s, which is the limit.',
        'Last seen: OK 00002',
        'Then try again: bun run --cwd app dev:full',
      ].join('\n')
    );
    expect(error.stack).toBe(error.message);
    expect(stopped?.aborted).toBe(true);
  });

  test('that never answers the signal is still left behind', async () => {
    const error = await failure(run(() => new Promise(() => {})).result);
    expect(error.message).toContain('gave up applying the migrations');
  });

  test('is ended at the ceiling though it is still moving', async () => {
    let turn = 0;
    const { result } = run(
      (watch) => forever(watch, () => watch.seen(`${turn++}`)),
      { ceilingMs: 200_000, since: -100_000 }
    );
    expect(await failureText(result)).toStartWith(
      'stack: gave up applying the migrations after 100s. The limit is 200s in all'
    );
  });

  test('that is slow says so every ten seconds, by name', async () => {
    const { result, lines } = run(({ sleep }) => sleep(35_000));
    await result;
    expect(lines).toEqual([
      'stack: still applying the migrations (10s)',
      'stack: still applying the migrations (20s)',
      'stack: still applying the migrations (30s)',
    ]);
  });

  test('that fails passes its own error on', async () => {
    const { result } = run(() => Promise.reject(new Error('no such role')));
    await expect(result).rejects.toThrow('no such role');
  });

  test('ends when it is interrupted, and the next one does not begin', async () => {
    const interrupt = new AbortController();
    const reason = new StackStepError('stack: SIGINT stopped the start.', 130);
    const first = run(
      (watch) => {
        interrupt.abort(reason);
        return forever(watch, () => {});
      },
      { interrupt: interrupt.signal }
    );
    expect(await failure(first.result)).toBe(reason);

    let hasBegun = false;
    const second = run(
      () => {
        hasBegun = true;
        return Promise.resolve();
      },
      { interrupt: interrupt.signal }
    );
    expect(await failure(second.result)).toBe(reason);
    expect(hasBegun).toBe(false);
  });
});

describe('untilReady', () => {
  test('waits for the yes', async () => {
    let asked = 0;
    await run((watch) =>
      untilReady(watch, () => Promise.resolve(++asked === 5))
    ).result;
    expect(asked).toBe(5);
  });

  test('ends at once when the process it waits on has exited', async () => {
    const { result, lines } = run((watch) =>
      untilReady(
        watch,
        () => Promise.resolve(false),
        Promise.resolve('it exited (code 1)')
      )
    );
    expect(await failureText(result)).toBe(
      'stack: failed applying the migrations: it exited (code 1)'
    );
    expect(lines).toEqual([]);
  });
});

describe('a command', () => {
  // The test's clock runs ahead of a real process, so no limit applies here.
  const NO_LIMIT = { stallMs: Infinity, ceilingMs: Infinity };

  test('that fails names the step and shows what it printed', async () => {
    const { result } = run(
      (watch) => mustRun(watch, ['sh', '-c', 'echo no such table; exit 3']),
      NO_LIMIT
    );
    expect(await failureText(result)).toBe(
      'stack: failed applying the migrations (code 3). no such table'
    );
  });

  test('is stopped with everything it started', async () => {
    const interrupt = new AbortController();
    let pid = 0;
    const { result } = run(
      (watch) =>
        mustRun(
          {
            ...watch,
            seen: (state) => {
              pid = Number(state);
              interrupt.abort(new StackStepError('stopped'));
            },
          },
          ['sh', '-c', 'sleep 600 & echo $$; wait']
        ),
      { ...NO_LIMIT, interrupt: interrupt.signal }
    );
    expect(await failureText(result)).toBe('stopped');
    expect(pid).toBeGreaterThan(0);
    // Each has been signaled by now; the system takes a moment to clear them.
    while (isGroupSignaled(pid, 0)) await Bun.sleep(1);
  });
});

test('in CI a stack that cannot start fails inside the step that starts it', async () => {
  const { startMs, stopMs, stallMs, callMs } = stackLimits(true);
  const { jobs } = Bun.YAML.parse(
    await Bun.file(
      path.join(import.meta.dir, '../.github/workflows/ci.yml')
    ).text()
  ) as {
    jobs: Record<
      string,
      { steps?: { run?: string; 'timeout-minutes'?: number }[] }
    >;
  };
  const starters = Object.values(jobs)
    .flatMap(({ steps = [] }) => steps)
    .filter(({ run: command = '' }) =>
      /playwright test|seed:check/.test(command)
    );
  expect(starters).toHaveLength(3);
  for (const step of starters) {
    expect(startMs + stopMs).toBeLessThan(
      (step['timeout-minutes'] ?? 0) * 60_000
    );
  }
  const local = stackLimits(false);
  expect(stallMs).toBeLessThan(local.stallMs);
  expect(callMs).toBeLessThan(local.callMs);
});
