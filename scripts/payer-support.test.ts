// What payer-support.yml runs each week (#3868), against a stand-in for
// Stedi's list and the GitHub API.
import { describe, expect, test } from 'bun:test';
import {
  differences,
  fetchPayerList,
  parsePayerList,
  syncIssue,
  type Difference,
  type Listed,
  type OurPayer,
} from './payer-support.ts';

const RUN_URL = 'https://github.com/markgoho/doula-cloud/actions/runs/7001';
const support = {
  eligibilityCheck: 'SUPPORTED',
  claimStatus: 'NOT_SUPPORTED',
  professionalClaimSubmission: 'SUPPORTED',
  claimPayment: 'ENROLLMENT_REQUIRED',
};
const hip: OurPayer = {
  id: 'mmc-ny-hip',
  name: 'HIP',
  clearinghouse: {
    eligibility: '55247',
    claims: '55247',
    transactionSupport: support,
  },
};
const listed = (over: Partial<Listed> = {}): Listed => ({
  primaryPayerId: '55247',
  transactionSupport: support,
  ...over,
});

describe('the comparison', () => {
  test('finds nothing where the two agree, and skips a payer with no id', () => {
    expect(differences([hip, { id: 'x', name: 'No ids' }], [listed()])).toEqual(
      []
    );
  });

  test('names the payer and the field that moved', () => {
    const moved = {
      ...support,
      professionalClaimSubmission: 'ENROLLMENT_REQUIRED',
    };
    expect(differences([hip], [listed({ transactionSupport: moved })])).toEqual(
      [
        {
          payer: 'HIP',
          payerId: '55247',
          field: 'professionalClaimSubmission',
          ours: 'SUPPORTED',
          theirs: 'ENROLLMENT_REQUIRED',
        },
      ]
    );
  });

  test('says when a payer has left the list, and when we state nothing', () => {
    expect(
      differences([hip], [listed({ primaryPayerId: '1' })]).map(
        ({ theirs }) => theirs
      )
    ).toEqual(Array.from({ length: 4 }, () => 'not on the list'));
    const silent = {
      ...hip,
      clearinghouse: { eligibility: '55247', claims: '55247' },
    };
    expect(differences([silent], [listed()])[0]?.ours).toBe('not stated');
  });

  test('finds a payer by an alias, and carries no text of another form', () => {
    const alias = listed({
      primaryPayerId: 'NEW',
      aliases: ['55247'],
      transactionSupport: { ...support, claimStatus: '@everyone [x](y)' },
    });
    const found = differences([hip], [alias]);
    expect(found).toHaveLength(1);
    expect(found[0]?.theirs).toBe('a value of another form');
  });
});

describe('reading the list', () => {
  test('refuses an answer that is not the whole list', () => {
    expect(() => parsePayerList('{"items":[]}')).toThrow('no payers');
    expect(() =>
      parsePayerList(
        JSON.stringify({ items: [listed()], nextPageToken: 'more' })
      )
    ).toThrow('more than one page');
    expect(() => parsePayerList('{"items":[{"primaryPayerId":"1"}]}')).toThrow(
      'no transactionSupport'
    );
  });

  test('fails when Stedi does not answer', async () => {
    await expect(
      fetchPayerList(async () => new Response('', { status: 503 }))
    ).rejects.toThrow('HTTP 503');
    expect(
      await fetchPayerList(async () => Response.json({ items: [listed()] }))
    ).toHaveLength(1);
  });
});

type Issue = { number: number; state: string; body: string };

function job(found: Difference[], issues: Issue[] = []) {
  const writes: {
    method: string;
    endpoint: string;
    input: { title?: string; body?: string; state?: string };
  }[] = [];
  syncIssue(
    found,
    (endpoint, method, input = {}) => {
      if (method === 'GET') return issues;
      writes.push({ method, endpoint, input });
      return { number: 42 };
    },
    RUN_URL
  );
  return writes;
}

const difference: Difference = {
  payer: 'HIP',
  payerId: '55247',
  field: 'claimStatus',
  ours: 'NOT_SUPPORTED',
  theirs: 'SUPPORTED',
};
const body = job([difference])[0]?.input.body ?? '';

describe('the issue', () => {
  test('is opened once, naming the payer, the field and both values', () => {
    const [opened, ...rest] = job([difference]);
    expect(rest).toEqual([]);
    expect(opened?.input).toMatchObject({
      title: 'Stedi changed what HIP needs an enrollment for',
      labels: ['payer-support'],
      assignees: ['markgoho'],
    });
    expect(body).toContain(
      '| HIP | 55247 | `claimStatus` | NOT_SUPPORTED | SUPPORTED |'
    );
  });

  test('is updated in silence while the same difference stands', () => {
    const writes = job([difference], [{ number: 7, state: 'open', body }]);
    expect(writes.map(({ endpoint }) => endpoint)).toEqual(['/7']);
  });

  test('gets a comment when the difference is another one', () => {
    const writes = job(
      [difference, { ...difference, payer: 'MVP' }],
      [{ number: 7, state: 'open', body }]
    );
    expect(writes.map(({ endpoint }) => endpoint)).toEqual([
      '/7',
      '/7/comments',
    ]);
    expect(writes[0]?.input.title).toContain('2 payers');
  });

  test('reopens when it was closed and the difference still stands', () => {
    const writes = job([difference], [{ number: 7, state: 'closed', body }]);
    expect(writes[0]?.input.state).toBe('open');
    expect(writes).toHaveLength(2);
  });

  test('closes once the two match, and nothing is written when none is open', () => {
    expect(job([])).toEqual([]);
    const writes = job([], [{ number: 7, state: 'open', body }]);
    expect(writes[1]?.input.state).toBe('closed');
  });
});
