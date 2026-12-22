/**
 * `scripts/ci-canceled.ts` -- whether `trunk-red.ts` opens an alarm for a
 * canceled run (#3900). The jobs and messages are those of real runs, cut
 * down; each test names its run.
 */
import { describe, expect, test } from 'bun:test';
import { CANCELED, classifyCanceled } from './ci-canceled.ts';

const TIMED_OUT = 'The job has exceeded the maximum execution time of 15m0s';
const SUPERSEDED =
  'Canceling since a higher priority waiting request for CI-refs/pull/3905/merge exists';
const STOPPED = 'The operation was canceled.';

const passed = (name: string) => ({
  id: 1,
  name,
  conclusion: 'success',
  completed_at: '2026-12-22T15:47:20Z',
  steps: [{ name: 'Set up job', conclusion: 'success' }],
  annotations: [],
});

const stopped = (name: string, step: string, annotations: string[]) => ({
  id: 2,
  name,
  conclusion: CANCELED,
  completed_at: '2026-12-22T16:02:23Z',
  steps: [
    { name: 'Set up job', conclusion: 'success' },
    { name: step, conclusion: CANCELED },
  ],
  annotations,
});

const neverStarted = (name: string, conclusion: string) => ({
  id: 3,
  name,
  conclusion,
  completed_at: '2026-12-22T18:03:29Z',
  steps: [],
  annotations: [],
});

describe('classifyCanceled', () => {
  test('a run canceled in the queue, with no jobs, is routine (51120563701)', () => {
    expect(classifyCanceled([]).red).toBe(false);
  });

  test('a run whose jobs were all canceled before a runner took them is routine', () => {
    expect(classifyCanceled([neverStarted('check', CANCELED)]).red).toBe(false);
  });

  test('a run in which a job ran out of time is red, and says which (51098167269)', () => {
    const verdict = classifyCanceled([
      passed('format'),
      stopped('api', 'Test', [TIMED_OUT, STOPPED]),
      neverStarted('migrate', 'skipped'),
    ]);
    expect(verdict).toEqual({ red: true, reason: `api: ${TIMED_OUT}` });
  });

  test('a run that a newer run replaced after its jobs started is routine (51128874287)', () => {
    const verdict = classifyCanceled([
      passed('format'),
      stopped('app', 'E2e test', [SUPERSEDED, STOPPED]),
      neverStarted('migrate', CANCELED),
    ]);
    expect(verdict.red).toBe(false);
    expect(verdict.reason).toContain('a newer run replaced it');
  });

  test('a timeout is red even when a newer run then stopped the other jobs', () => {
    const verdict = classifyCanceled([
      stopped('api-test (2)', 'Test', [TIMED_OUT, STOPPED]),
      stopped('app', 'E2e test', [SUPERSEDED, STOPPED]),
    ]);
    expect(verdict).toEqual({
      red: true,
      reason: `api-test (2): ${TIMED_OUT}`,
    });
  });

  test('a started run that was stopped for no known reason is red', () => {
    expect(classifyCanceled([stopped('api', 'Test', [STOPPED])])).toEqual({
      red: true,
      reason: 'api: no reason given',
    });
    expect(
      classifyCanceled([passed('format'), neverStarted('app', CANCELED)]).red
    ).toBe(true);
  });

  test('a rerun canceled in the queue is routine: the jobs it carries over are not its own', () => {
    const jobs = [passed('format'), neverStarted('api', CANCELED)];
    expect(classifyCanceled(jobs, '2026-12-22T17:00:00Z').red).toBe(false);
    expect(classifyCanceled(jobs, '2026-12-22T15:37:48Z').red).toBe(true);
  });
});
