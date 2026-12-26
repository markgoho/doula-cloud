/**
 * Which pull requests start Terraform's plans (#4874): the step of
 * terraform-plan.yml's `changes` job, against a stand-in `gh`, and the
 * condition each plan job puts on its answer.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/rmSync/writeFileSync with a mode; Bun has no temp-directory or recursive-remove API
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API

import { run } from '../.claude/hooks/run.ts';

const FILE = '.github/workflows/terraform-plan.yml';
type Job = { if: string; steps: { run?: string }[] };
const { jobs } = Bun.YAML.parse(
  fs.readFileSync(path.join(import.meta.dir, '..', FILE), 'utf8')
) as { jobs: Record<string, Job> };

let directory: string;
beforeAll(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'terraform-changes-'));
  fs.writeFileSync(
    path.join(directory, 'gh'),
    '#!/usr/bin/env bash\n[ -z "$GH_FAILS" ] || exit 1\nprintf "%s" "$LISTED"\n',
    { mode: 0o755 }
  );
});
afterAll(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

function answer(
  files: string[],
  { expected = files.length, isBroken = false } = {}
): string | undefined {
  const result = run(
    ['bash', '-e', '-c', jobs['changes']?.steps[0]?.run ?? ''],
    {
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH}`,
        LISTED: files.map((file) => `${file}\n`).join(''),
        GH_FAILS: isBroken ? '1' : '',
        FILES_URL: 'x',
        EXPECTED: String(expected),
        GITHUB_OUTPUT: '/dev/null',
      },
    }
  );
  return result.exitCode === 0 ? result.stdout.trim() : undefined;
}

describe('the changes job', () => {
  test.each([
    'terraform/iam.tf\t',
    'terraform/stripe-live/main.tf\t',
    `${FILE}\t`,
    '.github/actions/gcp-auth/action.yml\t',
    'scripts/stripe-plan.sh\t',
    'scripts/retry.sh\t',
    'docs/old.tf\tterraform/old.tf',
  ])('says yes for %s', (file) => {
    expect(answer(['docs/a.md\t', file])).toBe('terraform=true');
  });

  test('says no when nothing a plan reads changed', () => {
    expect(
      answer(['docs/infrastructure.md\t', 'app/src/terraform/x.ts\t'])
    ).toBe('terraform=false');
  });

  test('says yes when the list is shorter than the pull request', () => {
    expect(answer(['docs/a.md\t'], { expected: 3001 })).toBe('terraform=true');
  });

  test('fails when the list cannot be read', () => {
    expect(answer([], { isBroken: true })).toBeUndefined();
  });
});

describe.each(['plan', 'plan-stripe-sandbox', 'plan-stripe-live'])(
  'the %s job',
  (name) => {
    const willRun = (
      event: string,
      { author = 'markgoho', result = 'success', terraform = 'false' } = {}
    ) => {
      const js = (jobs[name]?.if ?? '')
        .replace(/^\$\{\{ (.*) \}\}$/, '$1')
        .replace('!cancelled()', 'true')
        .replaceAll('github.event_name', 'event')
        .replaceAll('github.event.pull_request.user.login', 'author')
        .replaceAll('needs.changes.result', 'result')
        .replaceAll('needs.changes.outputs.terraform', 'terraform');
      const evaluate = new Function(
        'event',
        'author',
        'result',
        'terraform',
        `return ${js};`
      ) as (...values: string[]) => boolean;
      return evaluate(event, author, result, terraform);
    };

    test('runs on a pull request only for a Terraform change', () => {
      expect(willRun('pull_request', { terraform: 'true' })).toBe(true);
      expect(willRun('pull_request')).toBe(false);
    });

    test('runs when the change could not be read', () => {
      expect(willRun('pull_request', { result: 'failure' })).toBe(true);
    });

    test.each(['push', 'schedule', 'workflow_dispatch'])(
      'always runs on a %s',
      (event) => {
        expect(willRun(event, { result: 'skipped', terraform: '' })).toBe(true);
      }
    );

    test("skips Dependabot's pull requests, which cannot sign in", () => {
      expect(
        willRun('pull_request', {
          author: 'dependabot[bot]',
          terraform: 'true',
        })
      ).toBe(false);
    });
  }
);
