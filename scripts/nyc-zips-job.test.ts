// What nyc-zips.yml and ci.yml's `scheduled-alive` job run after the comparison
// itself (#3892), against a stand-in for the GitHub API.
import { describe, expect, test } from 'bun:test';
import { run } from '../.claude/hooks/run.ts';
import { syncIssue } from './nyc-zips-issue.ts';
import type { Report } from './nyc-zips.ts';
import { problem, WATCHED } from './scheduled-alive.ts';

const REPO = 'markgoho/doula-cloud';
const RUN_URL = `https://github.com/${REPO}/actions/runs/7001`;
const BRANCH = 'chore/nyc-zips-0123456789';

type Call = {
  method: string;
  endpoint: string;
  input: { title?: string; body?: string; state?: string };
};
type Issue = {
  number: number;
  state: string;
  state_reason: string | null;
  body: string;
};

function job(report: Report, issues: Issue[] = []) {
  const reads: string[] = [];
  const writes: Call[] = [];
  syncIssue(
    report,
    (endpoint, method, input = {}) => {
      if (method === 'GET') {
        reads.push(endpoint);
        return issues;
      }
      writes.push({ method, endpoint, input });
      return { number: 42 };
    },
    REPO,
    RUN_URL
  );
  return { reads, writes };
}

const changed = (over: object = {}): Report => ({
  status: 'changed',
  quarter: '2027 quarter 1',
  branch: BRANCH,
  added: ['10999'],
  removed: [],
  splits: [],
  waits: [],
  ...over,
});
const pending = (over: Partial<Issue> = {}): Issue => ({
  number: 7,
  state: 'open',
  state_reason: null,
  body: `<!-- nyc-zips: ${BRANCH} -->`,
  ...over,
});
const same: Report = { status: 'same', quarter: '2027 quarter 1' };

describe('no change', () => {
  test('writes nothing', () => {
    const { reads, writes } = job(same);
    expect(writes).toEqual([]);
    expect(reads[0]).toContain('creator=github-actions%5Bbot%5D');
  });

  test('closes the issue of a change that has landed', () => {
    const { writes } = job(same, [pending()]);
    expect(writes.map(({ endpoint }) => endpoint)).toEqual([
      `/7/comments`,
      `/7`,
    ]);
    expect(writes[1]?.input.state).toBe('closed');
  });
});

describe('a change', () => {
  test('of added ZIPs opens one issue whose command merges on green', () => {
    const { writes } = job(changed());
    expect(writes.map(({ method }) => method)).toEqual(['POST', 'PATCH']);
    expect(writes[0]?.input).toMatchObject({
      title: 'The NYC ZIP list has new ZIPs: HUD 2027 quarter 1',
      labels: ['nyc-zips'],
      assignees: ['markgoho'],
    });
    const body = writes[1]?.input.body ?? '';
    expect(body).toContain('- **Added (1):** 10999');
    expect(body).toContain('- **Removed (0):** none');
    expect(body).toContain('Closes #42');
    expect(body).toContain(
      `' && gh pr merge ${BRANCH} --repo ${REPO} --squash --auto\n`
    );
    expect(body).not.toContain('waits for a person');
  });

  test('that waits says so, and its first command queues no merge', () => {
    const { writes } = job(
      changed({ removed: ['10002'], waits: ['10002 leaves the list'] })
    );
    expect(writes[0]?.input.title).toContain('needs a decision');
    const body = writes[1]?.input.body ?? '';
    expect(body).toContain('**This change waits for a person**');
    expect(body).toContain('- 10002 leaves the list');
    expect(body).not.toContain('&& gh pr merge');
  });

  test('the command is one a shell reads as gh and its arguments', () => {
    const { writes } = job(
      changed({ splits: ['11001 NYC: Queens 70.00%, Nassau 30.00%'] })
    );
    const command = /```sh\n([\s\S]*?)\n```/.exec(
      writes[1]?.input.body ?? ''
    )?.[1];
    const printed = run([
      'bash',
      '-c',
      `gh() { printf '[%s]' "$@"; echo; }; ${command ?? ''}`,
    ]);
    expect(printed.stderr).toBe('');
    expect(printed.stdout).toContain('[pr][create]');
    expect(printed.stdout).toContain(`[--head][${BRANCH}]`);
    expect(printed.stdout).toContain(`[pr][merge][${BRANCH}]`);
  });

  test('still pending next month updates its issue in silence', () => {
    const { writes } = job(changed(), [pending()]);
    expect(writes.map(({ endpoint }) => endpoint)).toEqual([`/7`]);
  });

  test('that replaces another keeps the issue and comments once', () => {
    const { writes } = job(changed(), [
      pending({ body: '<!-- nyc-zips: chore/nyc-zips-older -->' }),
    ]);
    expect(writes.map(({ endpoint }) => endpoint)).toEqual([
      `/7`,
      `/7/comments`,
    ]);
  });

  test('that a person declined is not raised again', () => {
    const { writes } = job(changed(), [
      pending({ state: 'closed', state_reason: 'not_planned' }),
    ]);
    expect(writes).toEqual([]);
  });

  test('whose issue was closed without it landing reopens that issue', () => {
    const { writes } = job(changed(), [
      pending({ state: 'closed', state_reason: 'completed' }),
    ]);
    expect(writes[0]?.input.state).toBe('open');
    expect(writes).toHaveLength(2);
  });

  test('the rule cannot place asks for a decision and offers no pull request', () => {
    const { writes } = job({
      status: 'undecided',
      quarter: '2027 quarter 1',
      reason: '11002 is shared equally by 36081 and 36059',
    });
    const body = writes[1]?.input.body ?? '';
    expect(body).toContain('- 11002 is shared equally by 36081 and 36059');
    expect(body).toContain('**This waits for a person**');
    expect(body).not.toContain('gh pr create');
  });
});

const passed = (at: string) => ({ workflow_runs: [{ created_at: at }] });

describe('scheduled-alive', () => {
  const nycZips = { file: 'nyc-zips.yml', maxDays: 45 };
  const now = new Date('2027-06-01T07:23:00Z');
  const active = { state: 'active', created_at: '2026-12-22T00:00:00Z' };

  test('a pass within 45 days is healthy, and an older one is not', () => {
    expect(problem(nycZips, active, passed('2027-04-17T11:47:00Z'), now)).toBe(
      undefined
    );
    expect(
      problem(nycZips, active, passed('2027-04-08T11:47:00Z'), now)
    ).toContain('has not passed on trunk for 53 days');
  });

  test('before the first pass the workflow counts from when it was added', () => {
    const none = { workflow_runs: [] };
    expect(problem(nycZips, active, none, new Date('2027-01-08'))).toBe(
      undefined
    );
    expect(problem(nycZips, active, none, now)).toContain('has not passed');
  });

  test('a disabled workflow is a problem at once', () => {
    expect(
      problem(
        nycZips,
        { ...active, state: 'disabled_inactivity' },
        passed('2027-05-31T00:00:00Z'),
        now
      )
    ).toContain('is disabled_inactivity');
  });

  test('watches each comparison of the claims rules with something outside, and the Help alarm', () => {
    expect(WATCHED.map(({ file }) => file)).toEqual([
      'nyc-zips.yml',
      'payer-support.yml',
      'claims-sources.yml',
      'claim-differences.yml',
      'stedi-test-claims.yml',
      'help-alarm.yml',
    ]);
  });

  test('ci.yml runs it nightly, never on a push or a pull request', async () => {
    const ci = Bun.YAML.parse(
      await Bun.file(`${import.meta.dir}/../.github/workflows/ci.yml`).text()
    ) as { jobs: Record<string, { if?: string }> };
    expect(ci.jobs['scheduled-alive']?.if).toBe(
      "github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'"
    );
  });
});
