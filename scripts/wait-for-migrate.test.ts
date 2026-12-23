/**
 * A workflow that starts beside `ci.yml` on a trunk push and reads the
 * production database must wait for that commit's `migrate` (#3204, #4121).
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/rmSync/readdirSync; Bun has no temp-directory or recursive-remove API
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API

import { run as runChild } from '../.claude/hooks/run.ts';
import { CANCELED } from './ci-canceled.ts';

const WORKFLOWS = path.join(import.meta.dir, '..', '.github', 'workflows');
const WAIT = 'wait-for-migrate';
const PAGES = 'practice-pages.yml';
const SHA = '8b41853e0f6a4b0c9d2e7f1a3c5b7d9e1f2a4c6e';

type Step = { run?: string; 'continue-on-error'?: boolean | string };
type Job = {
  name?: string;
  needs?: string | string[];
  if?: string;
  steps?: Step[];
  'continue-on-error'?: boolean | string;
};
type Workflow = { jobs: Record<string, Job> };
type Workflows = Record<string, Workflow>;

const real: Workflows = Object.fromEntries(
  fs
    .readdirSync(WORKFLOWS)
    .filter((file) => file.endsWith('.yml'))
    .map((file) => [
      file,
      Bun.YAML.parse(
        fs.readFileSync(path.join(WORKFLOWS, file), 'utf8')
      ) as Workflow,
    ])
);

const jobIn = (workflows: Workflows, file: string, name: string): Job => {
  const job = workflows[file]?.jobs[name];
  if (!job) throw new Error(`no job ${name} in ${file}`);
  return job;
};

const isReader = (job: Job) =>
  /cloud-sql-proxy|doula-cloud-pg|sync-practice-pages\.ts bundle/.test(
    JSON.stringify(job)
  );

const waitScript = (workflows: Workflows) =>
  (jobIn(workflows, PAGES, WAIT).steps ?? [])
    .map((step) => step.run ?? '')
    .join('\n');

const watchedJob = (workflows: Workflows) =>
  /select\(\.name == "([^"]+)"\)/.exec(waitScript(workflows))?.[1];

function upstream(jobs: Record<string, Job>, name: string): Set<string> {
  const direct = [jobs[name]?.needs ?? []].flat().filter((need) => jobs[need]);
  return new Set(direct.flatMap((need) => [need, ...upstream(jobs, need)]));
}

// `ci.yml` is left out: `migrate` is its own job there, and
// `ci-affected.test.ts` holds the order of its deploys.
function readers(workflows: Workflows) {
  return Object.entries(workflows)
    .filter(([file]) => file !== 'ci.yml')
    .flatMap(([file, { jobs }]) =>
      Object.keys(jobs)
        .filter((name) => isReader(jobIn(workflows, file, name)))
        .map((name) => ({ file, name, jobs }))
    );
}

const isFailureIgnored = (part?: Job | Step) =>
  (part?.['continue-on-error'] ?? false) !== false;

function orderProblems(workflows: Workflows): string[] {
  return readers(workflows).flatMap(({ file, name, jobs }) => {
    const before = upstream(jobs, name);
    if (!before.has(WAIT)) {
      return [
        `${file}: job "${name}" reads the production database but does not need "${WAIT}", so on a trunk push it can query a table before migrate has created or granted it (#3204)`,
      ];
    }
    const problems: string[] = [];
    for (const link of [name, ...before]) {
      const job = jobs[link];
      if (/\b(always|failure|cancelled)\s*\(/.test(job?.if ?? '')) {
        problems.push(
          `${file}: the if: on job "${link}" lets "${name}" read the production database after "${WAIT}" failed`
        );
      }
      if (
        isFailureIgnored(job) ||
        (link === WAIT && job?.steps?.some((step) => isFailureIgnored(step)))
      ) {
        problems.push(
          `${file}: continue-on-error on job "${link}" hides a failed migrate from "${name}"`
        );
      }
    }
    return problems;
  });
}

function targetProblems(workflows: Workflows): string[] {
  const watched = watchedJob(workflows);
  if (!watched) return [`${PAGES}: "${WAIT}" looks for no job by name`];
  const target = Object.entries(workflows['ci.yml']?.jobs ?? {}).find(
    ([key, job]) => (job.name ?? key) === watched
  )?.[1];
  if (!target) {
    return [
      `${PAGES}: "${WAIT}" looks for a job named "${watched}", and ci.yml has none, so it would release the bundle without waiting for a migration`,
    ];
  }
  return target.steps?.some((step) => step.run?.includes('scripts/migrate.sh'))
    ? []
    : [`ci.yml: job "${watched}" does not run scripts/migrate.sh`];
}

const changed = (edit: (workflows: Workflows) => void) => {
  const copy = structuredClone(real);
  edit(copy);
  return copy;
};

describe('the order of the jobs that read the production database', () => {
  test('the bundle job is recognized as one of them', () => {
    expect(readers(real).map(({ file, name }) => `${file} ${name}`)).toContain(
      `${PAGES} bundle`
    );
  });

  test('each one outside ci.yml waits for migrate, and does not run when the wait fails', () => {
    expect(orderProblems(real)).toEqual([]);
  });

  test('the job the wait looks for is the one in ci.yml that migrates', () => {
    expect(targetProblems(real)).toEqual([]);
  });

  test('a bundle job that needs nothing is refused', () => {
    const problems = orderProblems(
      changed((workflows) => {
        delete jobIn(workflows, PAGES, 'bundle').needs;
      })
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('job "bundle" reads the production database');
  });

  test('a renamed wait job is refused', () => {
    const problems = orderProblems(
      changed((workflows) => {
        const jobs = workflows[PAGES]?.jobs ?? {};
        jobs['wait'] = jobIn(workflows, PAGES, WAIT);
        delete jobs[WAIT];
      })
    );
    expect(problems).toHaveLength(1);
  });

  test.each([PAGES, 'legislation.yml'])(
    'another job in %s that reads the database without waiting is refused',
    (file) => {
      const problems = orderProblems(
        changed((workflows) => {
          const { jobs } = workflows[file] ?? { jobs: {} };
          jobs['export'] = { steps: [{ run: 'cloud-sql-proxy --port 5432' }] };
        })
      );
      expect(problems).toHaveLength(1);
      expect(problems[0]).toStartWith(`${file}: job "export"`);
    }
  );

  test('a job that waits through another job is accepted', () => {
    const problems = orderProblems(
      changed((workflows) => {
        const { jobs } = workflows[PAGES] ?? { jobs: {} };
        jobs['export'] = {
          needs: ['bundle'],
          steps: [{ run: 'cloud-sql-proxy --port 5432' }],
        };
      })
    );
    expect(problems).toEqual([]);
  });

  test.each(['${{ always() }}', '${{ !cancelled() }}', 'failure()'])(
    'a bundle job with if: %s is refused',
    (condition) => {
      const problems = orderProblems(
        changed((workflows) => {
          jobIn(workflows, PAGES, 'bundle').if = condition;
        })
      );
      expect(problems).toHaveLength(1);
    }
  );

  test('a wait whose failure is ignored is refused', () => {
    const onJob = changed((workflows) => {
      jobIn(workflows, PAGES, WAIT)['continue-on-error'] = true;
    });
    const onStep = changed((workflows) => {
      const { steps = [] } = jobIn(workflows, PAGES, WAIT);
      for (const step of steps) step['continue-on-error'] = true;
    });
    expect(orderProblems(onJob)).toHaveLength(1);
    expect(orderProblems(onStep)).toHaveLength(1);
  });

  test('a migrate job renamed in ci.yml is refused', () => {
    const byKey = changed((workflows) => {
      const jobs = workflows['ci.yml']?.jobs ?? {};
      jobs['migrations'] = jobIn(workflows, 'ci.yml', 'migrate');
      delete jobs['migrate'];
    });
    const byName = changed((workflows) => {
      jobIn(workflows, 'ci.yml', 'migrate').name = 'Apply migrations';
    });
    expect(targetProblems(byKey)[0]).toContain('ci.yml has none');
    expect(targetProblems(byName)[0]).toContain('ci.yml has none');
  });
});

describe('the wait-for-migrate step', () => {
  let directory: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wait-for-migrate-'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  type CiRun = { status: string; conclusion?: string; migrate?: string };

  // Run 1 is the commit's own CI run and run 2 the newest one on trunk.
  // `sleep` moves the script's clock, so a timeout takes no real time.
  function wait(runs: { own?: CiRun; newest?: CiRun }) {
    const view = ({ status, conclusion, migrate }: CiRun) =>
      JSON.stringify({
        status,
        conclusion,
        jobs: [
          { name: 'app', conclusion: 'success' },
          { name: watchedJob(real), conclusion: migrate },
        ],
      });
    const newestId = runs.newest ? '2' : '1';
    fs.writeFileSync(
      path.join(directory, 'gh'),
      [
        '#!/usr/bin/env bash',
        `echo "$*" >> '${directory}/calls'`,
        'case "$*" in',
        `  "run list "*" --commit ${SHA} "*) echo '${runs.own ? '1' : ''}' ;;`,
        `  "run list "*" --branch trunk "*) echo '${newestId}' ;;`,
        `  "run view 1 "*) echo '${runs.own ? view(runs.own) : ''}' ;;`,
        `  "run view 2 "*) echo '${runs.newest ? view(runs.newest) : ''}' ;;`,
        '  *) echo "unexpected: $*" >&2; exit 1 ;;',
        'esac',
        '',
      ].join('\n'),
      { mode: 0o755 }
    );
    const clock = path.join(directory, 'clock.sh');
    fs.writeFileSync(clock, 'sleep() { SECONDS=$((SECONDS + $1 * 10)); }\n');
    const result = runChild(['bash', '-e', '-c', waitScript(real)], {
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH}`,
        BASH_ENV: clock,
        GITHUB_REPOSITORY: 'owner/repo',
        GITHUB_SHA: SHA,
      },
    });
    const calls = fs
      .readFileSync(path.join(directory, 'calls'), 'utf8')
      .trim()
      .split('\n');
    return { ...result, calls };
  }

  test("reads ci.yml's push run for the commit being built, not the newest run", () => {
    const result = wait({
      own: { status: 'in_progress', migrate: 'success' },
      newest: { status: 'completed', conclusion: 'failure' },
    });
    expect(result.exitCode).toBe(0);
    expect(result.calls).toHaveLength(2);
    expect(result.calls[0]).toContain(
      `--workflow ci.yml --event push --commit ${SHA}`
    );
    expect(result.calls[1]).toStartWith('run view 1 ');
  });

  test.each(['failure', 'timed_out'])(
    'fails when migrate ended as %s',
    (migrate) => {
      const result = wait({
        own: { status: 'completed', conclusion: 'failure', migrate },
      });
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toContain('migrate did not succeed');
    }
  );

  test('does not release while migrate is pending, and fails at the deadline', () => {
    const result = wait({ own: { status: 'in_progress' } });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('Timed out waiting for migrate');
    expect(result.calls.length).toBeGreaterThan(2);
  });

  test('does not release while the commit has no CI run yet', () => {
    const result = wait({});
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('Timed out waiting for migrate');
  });

  test('follows the newest trunk run when its own was canceled', () => {
    const own = { status: 'completed', conclusion: CANCELED };
    expect(
      wait({ own, newest: { status: 'in_progress', migrate: 'success' } })
        .exitCode
    ).toBe(0);
    expect(
      wait({ own, newest: { status: 'in_progress', migrate: 'failure' } })
        .exitCode
    ).toBe(1);
    expect(wait({ own }).exitCode).toBe(1);
  });
});
