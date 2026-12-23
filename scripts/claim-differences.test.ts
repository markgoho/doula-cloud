// What claim-differences.yml runs each week (#3703), against a stand-in for
// the GitHub API.
import { describe, expect, test } from 'bun:test';
import {
  issueText,
  markerOf,
  parseDifferences,
  summary,
  syncIssues,
  type Difference,
  type Differences,
} from './claim-differences.ts';

const RUN_URL = 'https://github.com/markgoho/doula-cloud/actions/runs/7001';
const less: Difference = {
  payerId: 'medicaid-ny',
  payerName: 'New York Medicaid',
  procedureCode: 'T1032',
  compared: 'paid_less',
  rules: [
    { id: 'N3', rule: 'T1032 pays $93.75 in NYC and $84.37 elsewhere' },
    { id: 'N5', rule: 'The rates start 2024-03-01' },
  ],
  claims: 4,
  practices: 2,
  lastOn: '2027-03-20',
  amounts: [
    {
      region: 'rest-of-state',
      expectedCents: 8437,
      settledCents: 5000,
      codes: ['45'],
      claims: 4,
    },
  ],
};
const found = (...recurring: Difference[]): Differences => ({
  since: '2026-12-20',
  lines: 9,
  cannotTell: 2,
  noRule: 1,
  recurring,
});
const issue = (over: object = {}) => ({
  number: 12,
  state: 'open',
  state_reason: null,
  closed_at: null,
  body: `text\n\n${markerOf(less)}`,
  ...over,
});

function run(differences: Differences, issues: object[]) {
  const calls: { endpoint: string; method: string; input?: unknown }[] = [];
  const done = syncIssues(
    differences,
    (endpoint, method, input) => {
      calls.push({ endpoint, method, input });
      return method === 'GET' ? issues : { number: 31 };
    },
    RUN_URL
  );
  return { done, writes: calls.filter(({ method }) => method !== 'GET') };
}

describe('the issue', () => {
  test('names the rule, the amounts and the codes', () => {
    const { title, body } = issueText(less, '2026-12-20', RUN_URL);
    expect(title).toBe(
      'New York Medicaid pays less than rule N3 says for T1032'
    );
    expect(body).toContain('on 4 Claims in 2 Practices since 2026-12-20');
    expect(body).toContain('- **N3**: T1032 pays $93.75');
    expect(body).toContain('| rest-of-state | $84.37 | $50.00 | 45 | 4 |');
  });

  test('says a payment of the whole charge is a floor, and an amount not on file', () => {
    const { title, body } = issueText(
      {
        ...less,
        compared: 'paid_more',
        practices: 1,
        amounts: [
          {
            region: 'nyc',
            settledCents: 9000,
            atLeast: true,
            codes: [],
            claims: 6,
          },
        ],
      },
      '2026-12-20',
      RUN_URL
    );
    expect(title).toContain('pays more than rule N3');
    expect(body).toContain('in 1 Practice since');
    expect(body).toContain('| nyc | not known | at least $90.00 | none | 6 |');
  });
});

const fixed = (day: string) =>
  issue({
    state: 'closed',
    state_reason: 'completed',
    closed_at: `${day}T10:00:00Z`,
  });

describe('one issue for each set of rules', () => {
  test('opens one, assigned and labeled', () => {
    const { done, writes } = run(found(less), []);
    expect(done).toEqual(['opened #31']);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.input).toMatchObject({
      labels: ['claim-differences'],
      assignees: ['markgoho'],
    });
  });

  test('updates the one that is open and opens no second', () => {
    const { done, writes } = run(found({ ...less, claims: 9 }), [issue()]);
    expect(done).toEqual(['updated #12']);
    expect(writes.map(({ endpoint }) => endpoint)).toEqual(['/12']);
  });

  test('leaves a declined one closed', () => {
    const declined = issue({ state: 'closed', state_reason: 'not_planned' });
    expect(run(found(less), [declined])).toEqual({
      done: ['left #12 closed'],
      writes: [],
    });
  });

  test('opens a fixed one again only for a later payment', () => {
    expect(run(found(less), [fixed('2027-03-20')]).done).toEqual([
      'left #12 closed',
    ]);
    expect(run(found(less), [fixed('2027-03-19')]).done).toEqual([
      'updated #12',
    ]);
  });

  test('closes one that no longer recurs, and leaves a closed one', () => {
    const { done, writes } = run(found(), [
      issue(),
      issue({ number: 13, state: 'closed' }),
    ]);
    expect(done).toEqual(['closed #12']);
    expect(writes.map(({ endpoint }) => endpoint)).toEqual([
      '/12/comments',
      '/12',
    ]);
  });
});

test('the summary says what could not be judged', () => {
  expect(summary(found(less))).toContain('no amount is on file: 2');
  expect(summary(found(less))).toContain('Recurring differences: 1');
});

test('an answer of another shape fails the run', () => {
  expect(() => parseDifferences('{"message":"no"}')).toThrow('another shape');
  const answer = JSON.stringify(found(less));
  expect(parseDifferences(answer).recurring).toHaveLength(1);
});
