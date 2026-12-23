/**
 * What keeps app/'s gate whole now that it is split over jobs (#4091): the
 * `app` check stands for every part, the e2e legs run every Playwright
 * project and every shard of it, and only trunk writes the shared caches.
 */

import { describe, expect, test } from 'bun:test';
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { run as runChild } from '../.claude/hooks/run.ts';

type Step = {
  name?: string;
  uses?: string;
  run?: string;
  if?: string;
  env?: Record<string, string>;
  with?: Record<string, string>;
};
type CiJob = {
  if: string;
  needs: string | string[];
  strategy?: { matrix: { shard?: number[]; include?: { args: string }[] } };
  steps: Step[];
};

const root = path.join(import.meta.dir, '..');
const text = (file: string) => Bun.file(path.join(root, file)).text();
const { jobs } = Bun.YAML.parse(await text('.github/workflows/ci.yml')) as {
  jobs: Record<string, CiJob>;
};

function job(name: string): CiJob {
  const found = jobs[name];
  if (!found) throw new Error(`no ${name} job in ci.yml`);
  return found;
}

const PARTS = ['app-lint', 'app-unit', 'app-coverage', 'app-e2e'];

describe('the app check', () => {
  test('waits for every part, and runs even when one of them failed', () => {
    expect(job('app').needs).toEqual(['changes', ...PARTS]);
    expect(job('app').if).toStartWith('${{ always() && ');
  });

  const outcome = (results: Record<string, string>) => {
    const [step] = job('app').steps;
    const environment = Object.fromEntries(
      Object.entries(step?.env ?? {}).map(([name, value]) => {
        const part = /^\$\{\{ needs\.([\w-]+)\.result \}\}$/.exec(value)?.[1];
        return [name, results[part ?? ''] ?? ''];
      })
    );
    return runChild(['bash', '-e', '-c', step?.run ?? ''], {
      env: { ...process.env, ...environment },
    }).exitCode;
  };
  const passed = Object.fromEntries(PARTS.map((part) => [part, 'success']));

  test('passes when every part passed', () => {
    expect(outcome(passed)).toBe(0);
  });

  test.each(PARTS)('fails when %s did not pass', (part) => {
    for (const bad of ['failure', 'cancelled', 'skipped', '']) {
      expect(outcome({ ...passed, [part]: bad })).not.toBe(0);
    }
  });
});

describe('the e2e legs', () => {
  const legs = (job('app-e2e').strategy?.matrix.include ?? []).map(
    (leg) => leg.args
  );

  test('run every project playwright.config.ts declares', async () => {
    const constants = await text('app/e2e/clockProject.ts');
    const config = await text('app/playwright.config.ts');
    const declared = config
      .slice(config.indexOf('projects: ['))
      .matchAll(/\bname: (\w+)/g)
      .map(
        ([, name]) =>
          new RegExp(`${name} = '([^']+)'`).exec(constants)?.[1] ?? name
      )
      .toArray();
    const run = legs.map((leg) => /--project=(\S+)/.exec(leg)?.[1]);
    expect(declared.length).toBeGreaterThan(0);
    expect(new Set(run)).toEqual(new Set(declared));
  });

  test('hold every shard of a sharded project once', () => {
    const shards = Map.groupBy(
      legs.filter((leg) => leg.includes('--shard=')),
      (leg) => /--project=(\S+)/.exec(leg)?.[1]
    );
    for (const group of shards.values()) {
      expect(group.map((leg) => /--shard=(\S+)/.exec(leg)?.[1])).toEqual(
        group.map((_, index) => `${index + 1}/${group.length}`)
      );
    }
  });
});

test('the unit shards count from 1 and the merge takes every blob', () => {
  const shards = job('app-unit').strategy?.matrix.shard ?? [];
  expect(shards).toEqual(shards.map((_, index) => index + 1));
  const run = job('app-unit').steps.find(({ name }) => name === 'Unit test');
  expect(run?.run).toContain(
    '--shard=${{ matrix.shard }}/${{ strategy.job-total }}'
  );
  const download = job('app-coverage').steps.find(({ uses }) =>
    uses?.startsWith('actions/download-artifact')
  );
  expect(download?.with?.pattern).toBe('app-unit-blob-*');
});

test('only trunk saves the Go caches and the image layers', async () => {
  const action = Bun.YAML.parse(
    await text('.github/actions/setup-go/action.yml')
  ) as { runs: { steps: Step[] } };
  const saving = action.runs.steps.filter(({ uses }) =>
    uses?.startsWith('actions/cache@')
  );
  expect(saving.map((step) => step.if)).toEqual([
    "github.ref == 'refs/heads/trunk'",
  ]);
  const build = job('api-image').steps.find(({ uses }) =>
    uses?.startsWith('docker/build-push-action')
  );
  expect(build?.with?.['cache-to']).toStartWith(
    "${{ github.ref == 'refs/heads/trunk' && "
  );
});
