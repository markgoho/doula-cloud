/**
 * `.claude/hooks/announce-trunk-red.ts` -- what a session is told at its
 * start about trunk (#1021, #1672, #4112). Each test spawns the real hook
 * against a stand-in `gh` (the `GH_BIN` seam) that answers from fixtures.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/rmSync, and sync writes in synchronous helpers; Bun has no temp-directory or recursive-remove API
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API

import { run as runChild } from '../.claude/hooks/run.ts';
import { CANCELED } from './ci-canceled.ts';

const HOOK = path.join(
  import.meta.dir,
  '..',
  '.claude',
  'hooks',
  'announce-trunk-red.ts'
);
const TIMED_OUT = 'The job has exceeded the maximum execution time of 15m0s';
const SUPERSEDED =
  'Canceling since a higher priority waiting request for CI-refs/heads/trunk exists';
const SITE_FILE = 'firebase-hosting-merge.yml';
const SITE_NAME = 'Deploy the marketing site to Firebase Hosting on merge';

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'announce-trunk-red-'));
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

const url = (id: number) =>
  `https://github.com/markgoho/doula-cloud/actions/runs/${id}`;

const workflowRun = (
  id: number,
  conclusion: string | null,
  { name = 'CI', event = 'push' } = {}
) => ({
  id,
  name,
  event,
  status: conclusion === null ? 'in_progress' : 'completed',
  conclusion,
  head_sha: String(id).padEnd(40, 'a'),
  head_commit: { message: 'A subject no announcement repeats' },
  html_url: url(id),
  run_attempt: 1,
});

const alarmIssue = (number: number, file: string) => ({
  number,
  body: `It failed.\n\n<!-- trunk-red: .github/workflows/${file} -->`,
});

const failedJob = (name: string) => [
  { id: 1, name: 'format', conclusion: 'success', steps: [] },
  { id: 2, name, conclusion: 'failure', steps: [] },
];

const stoppedJob = (id: number, name: string) => [
  {
    id,
    name,
    conclusion: CANCELED,
    steps: [{ name: 'Test', conclusion: CANCELED }],
  },
];

type Fixtures = {
  /**
  The trunk runs of each workflow, by its file name, newest first.
  */
  runs?: Record<string, object[]>;
  issues?: object[];
  /**
  The jobs of each run, by its id. A run that is not here fails to read.
  */
  jobs?: Record<number, object[]>;
  /**
  The messages of each job's annotations, by the job's id.
  */
  annotations?: Record<number, string[]>;
};

function standIn(fixtures: Fixtures): string {
  const answers: [string, unknown][] = [
    ...Object.entries(fixtures.runs ?? {}).map(
      ([file, runs]): [string, unknown] => [
        `/actions/workflows/${file}/runs?branch=trunk&`,
        { workflow_runs: runs },
      ]
    ),
    ...Object.entries(fixtures.jobs ?? {}).map(
      ([id, jobs]): [string, unknown] => [
        `/actions/runs/${id}/attempts/1/jobs?`,
        { jobs },
      ]
    ),
    ...Object.entries(fixtures.annotations ?? {}).map(
      ([id, messages]): [string, unknown] => [
        `/check-runs/${id}/annotations`,
        messages.map((message) => ({ message })),
      ]
    ),
  ];
  if (fixtures.issues) {
    answers.push(['/issues?labels=trunk-red&state=open&', fixtures.issues]);
  }
  return executable(
    [
      '#!/usr/bin/env bun',
      `const answers = ${JSON.stringify(answers)};`,
      'const endpoint = process.argv[3];',
      'const found = answers.find(([part]) => endpoint.includes(part));',
      "if (!found) { console.error('HTTP 502'); process.exit(1); }",
      'console.log(JSON.stringify(found[1]));',
    ].join('\n')
  );
}

function executable(source: string): string {
  const bin = path.join(directory, 'gh');
  fs.writeFileSync(bin, `${source}\n`, { mode: 0o755 });
  return bin;
}

function announce(gh: string): string {
  const result = runChild(['bun', HOOK], {
    cwd: directory,
    env: { ...process.env, GH_BIN: gh },
  });
  expect(result.exitCode).toBe(0);
  expect(result.stderr).toBe('');
  return result.stdout;
}

describe('CI on trunk', () => {
  test('that failed is announced with its job, run and alarm issue', () => {
    const said = announce(
      standIn({
        runs: {
          'ci.yml': [
            workflowRun(12, null),
            workflowRun(11, 'failure'),
            workflowRun(10, 'success'),
          ],
        },
        issues: [alarmIssue(4200, 'ci.yml')],
        jobs: { 11: failedJob('migrate') },
      })
    );
    expect(said).toStartWith('TRUNK IS RED.');
    expect(said).toContain('CI failed on 11aaaaaa — failing job(s): migrate.');
    expect(said).toContain('This is the first failing run.');
    expect(said).toContain(url(11));
    expect(said).toContain('#4200');
  });

  test('that ran out of time is announced with its job and run, and counts in the streak', () => {
    const said = announce(
      standIn({
        runs: {
          'ci.yml': [
            workflowRun(13, CANCELED),
            workflowRun(12, CANCELED),
            workflowRun(11, 'failure'),
            workflowRun(10, 'success'),
          ],
        },
        issues: [],
        jobs: { 13: stoppedJob(130, 'api'), 12: [] },
        annotations: { 130: [TIMED_OUT] },
      })
    );
    expect(said).toContain(`api: ${TIMED_OUT}`);
    expect(said).toContain(url(13));
    expect(said).toContain('It has failed 2 runs in a row');
  });

  test('that a newer run replaced is not announced', () => {
    const said = announce(
      standIn({
        runs: {
          'ci.yml': [
            workflowRun(12, CANCELED),
            workflowRun(11, CANCELED),
            workflowRun(10, 'success'),
            workflowRun(9, 'failure'),
          ],
        },
        issues: [],
        jobs: { 12: [], 11: stoppedJob(110, 'app') },
        annotations: { 110: [SUPERSEDED] },
      })
    );
    expect(said).toBe('');
  });

  test('that a newer run replaced does not hide the failed run before it, however many there are', () => {
    const replaced = Array.from({ length: 8 }, (_, index) => 30 - index);
    const replacedRuns = replaced.map((id) => workflowRun(id, CANCELED));
    const noJobs = Object.fromEntries(replaced.map((id) => [id, []]));
    const said = announce(
      standIn({
        runs: {
          'ci.yml': [
            ...replacedRuns,
            workflowRun(11, 'failure'),
            workflowRun(10, 'failure'),
          ],
        },
        issues: [],
        jobs: {
          ...noJobs,
          11: failedJob('migrate'),
        },
      })
    );
    expect(said).toContain(url(11));
    expect(said).toContain('It has failed at least 2 runs in a row');
  });

  test('that passed is silent, though the alarm of an earlier commit is open', () => {
    const said = announce(
      standIn({
        runs: { 'ci.yml': [workflowRun(11, 'success')] },
        issues: [alarmIssue(4200, 'ci.yml')],
      })
    );
    expect(said).toBe('');
  });
});

describe('another watched workflow', () => {
  const siteFailed = workflowRun(21, 'failure', {
    name: SITE_NAME,
    event: 'repository_dispatch',
  });

  test('that is red is announced while CI is green, without the commit as the cause', () => {
    const said = announce(
      standIn({
        runs: {
          'ci.yml': [workflowRun(11, 'success')],
          [SITE_FILE]: [siteFailed],
        },
        issues: [alarmIssue(4201, SITE_FILE)],
        jobs: { 21: failedJob('deploy') },
      })
    );
    expect(said).toContain(`${SITE_NAME} failed on a repository_dispatch run`);
    expect(said).toContain('failing job(s): deploy');
    expect(said).toContain(url(21));
    expect(said).toContain('#4201');
    expect(said).not.toContain('A subject no announcement repeats');
    expect(said).not.toContain('migrate');
  });

  test('is announced together with a red CI', () => {
    const said = announce(
      standIn({
        runs: {
          'ci.yml': [workflowRun(11, 'failure')],
          [SITE_FILE]: [siteFailed],
        },
        issues: [alarmIssue(4201, SITE_FILE), alarmIssue(4200, 'ci.yml')],
        jobs: { 11: failedJob('migrate'), 21: failedJob('deploy') },
      })
    );
    expect(said).toContain(url(11));
    expect(said).toContain(url(21));
  });

  test('that passed since its alarm opened is silent', () => {
    const said = announce(
      standIn({
        runs: {
          'ci.yml': [workflowRun(11, 'success')],
          [SITE_FILE]: [workflowRun(22, 'success', { name: SITE_NAME })],
        },
        issues: [alarmIssue(4201, SITE_FILE)],
      })
    );
    expect(said).toBe('');
  });
});

describe('a read that fails', () => {
  test('is silent when there is no gh', () => {
    expect(announce(path.join(directory, 'absent'))).toBe('');
  });

  test('is silent when every call is refused', () => {
    expect(announce(standIn({}))).toBe('');
  });

  test('is silent when the answer is not JSON', () => {
    expect(announce(executable('#!/bin/sh\necho "<html>"'))).toBe('');
  });

  test('is silent when a canceled run cannot be judged', () => {
    const said = announce(
      standIn({
        runs: {
          'ci.yml': [workflowRun(11, CANCELED), workflowRun(10, 'success')],
        },
        issues: [],
        jobs: { 11: stoppedJob(110, 'api') },
      })
    );
    expect(said).toBe('');
  });

  test('still announces a red CI when only its detail is missing', () => {
    const said = announce(
      standIn({ runs: { 'ci.yml': [workflowRun(11, 'failure')] } })
    );
    expect(said).toContain('CI failed on 11aaaaaa.');
    expect(said).toContain(url(11));
  });
});
