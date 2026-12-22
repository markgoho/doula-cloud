#!/usr/bin/env bun
// `bun scripts/payer-support.ts [--issue]`: compares what each payer in
// api/internal/payerrates/rates.json takes, and needs an enrollment for, with
// Stedi's public payer list (#3868). With `--issue`, as payer-support.yml runs
// it each week, the differences go in one issue. docs/environment.md, "What
// each payer needs an enrollment for", has the rest.
import { issuesApi, type Api } from './nyc-zips-issue.ts';
import { parseJson } from './parseJson.ts';

export const PAYER_LIST =
  'https://payers.us.stedi.com/2024-04-01/public/payers';
const RATES_FILE = `${import.meta.dir}/../api/internal/payerrates/rates.json`;
const LABEL = 'payer-support';
const ASSIGNEE = 'markgoho';

const FIELDS = [
  'eligibilityCheck',
  'claimStatus',
  'professionalClaimSubmission',
  'claimPayment',
] as const;
type Field = (typeof FIELDS)[number];
type Support = Partial<Record<Field, string>>;

export type Listed = {
  primaryPayerId: string;
  aliases?: string[];
  transactionSupport: Support;
};
export type OurPayer = {
  id: string;
  name: string;
  clearinghouse?: {
    eligibility: string;
    claims: string;
    transactionSupport?: Support;
  };
};
export type Difference = {
  payer: string;
  payerId: string;
  field: string;
  ours: string;
  theirs: string;
};

type Fetcher = (url: string) => Promise<Response>;

export function parsePayerList(text: string): Listed[] {
  const list = parseJson<{ items?: unknown; nextPageToken?: unknown }>(text);
  if (!Array.isArray(list.items) || list.items.length === 0) {
    throw new Error('Stedi: the response has no payers.');
  }
  if (list.nextPageToken !== undefined) {
    throw new Error('Stedi: the list has more than one page now.');
  }
  const items = list.items as Listed[];
  const isListed = (payer: Listed) =>
    typeof payer.primaryPayerId === 'string' &&
    typeof payer.transactionSupport === 'object';
  if (items.some((payer) => !isListed(payer))) {
    throw new Error('Stedi: a payer has no id or no transactionSupport.');
  }
  return items;
}

export async function fetchPayerList(
  fetcher: Fetcher = fetch
): Promise<Listed[]> {
  const response = await fetcher(PAYER_LIST);
  if (!response.ok) throw new Error(`Stedi: HTTP ${response.status}.`);
  return parsePayerList(await response.text());
}

const word = (value: unknown): string => {
  if (value === undefined) return 'not stated';
  return typeof value === 'string' && /^[A-Z_]{1,40}$/.test(value)
    ? value
    : 'a value of another form';
};

function find(list: Listed[], payerId: string): Listed | undefined {
  return (
    list.find((payer) => payer.primaryPayerId === payerId) ??
    list.find((payer) => payer.aliases?.includes(payerId))
  );
}

export function differences(ours: OurPayer[], list: Listed[]): Difference[] {
  const found: Difference[] = [];
  for (const { name, clearinghouse } of ours) {
    if (clearinghouse === undefined) continue;
    const { eligibility, claims, transactionSupport = {} } = clearinghouse;
    for (const field of FIELDS) {
      const payerId = field === 'eligibilityCheck' ? eligibility : claims;
      const listed = find(list, payerId);
      const expected = word(transactionSupport[field]);
      const theirs =
        listed === undefined
          ? 'not on the list'
          : word(listed.transactionSupport[field]);
      if (expected !== theirs) {
        found.push({ payer: name, payerId, field, ours: expected, theirs });
      }
    }
  }
  return found;
}

const line = ({ payer, payerId, field, ours, theirs }: Difference) =>
  `${payer} (${payerId}) ${field}: rates.json ${ours}, Stedi ${theirs}`;

const markerOf = (found: Difference[]) =>
  `<!-- ${LABEL}: ${new Bun.CryptoHasher('sha256')
    .update(found.map((one) => line(one)).join('\n'))
    .digest('hex')
    .slice(0, 16)} -->`;

export function issueText(
  found: Difference[],
  runUrl: string
): { title: string; body: string } {
  const payers = [...new Set(found.map(({ payer }) => payer))];
  const [first = ''] = payers;
  return {
    title: `Stedi changed what ${payers.length === 1 ? first : `${payers.length} payers`} needs an enrollment for`,
    body: [
      "Stedi's public payer list no longer matches `api/internal/payerrates/rates.json`.",
      [
        '| Payer | Id | Field | rates.json | Stedi |',
        '| --- | --- | --- | --- | --- |',
        ...found.map(
          ({ payer, payerId, field, ours, theirs }) =>
            `| ${payer} | ${payerId} | \`${field}\` | ${ours} | ${theirs} |`
        ),
      ].join('\n'),
      'Until `rates.json` follows, a Claim can be held for an enrollment the payer does not need, or sent without one it does.',
      "**To fix it:** set each field under the payer's `clearinghouse.transactionSupport` to Stedi's value, set the source's `checked` date, and run `bun run --cwd app sync-payer-rates`. A payer that is not on the list needs its new id first. The next run closes this issue once the two match: `gh workflow run payer-support.yml`.",
      `**List:** ${PAYER_LIST}\n**Run:** ${runUrl}`,
      markerOf(found),
    ].join('\n\n'),
  };
}

type Issue = { number: number; state: string; body: string | null };

/**
One issue holds what differs now. A closed one reopens while the same difference stands.
*/
export function syncIssue(
  found: Difference[],
  api: Api,
  runUrl: string
): string {
  const issues = api(
    `?labels=${LABEL}&creator=github-actions%5Bbot%5D&state=all&per_page=100`,
    'GET'
  ) as Issue[];
  const open = issues.filter((issue) => issue.state === 'open');
  const comment = (issue: number, body: string) =>
    api(`/${issue}/comments`, 'POST', { body });
  if (found.length === 0) {
    for (const { number } of open) {
      comment(
        number,
        `\`rates.json\` matches Stedi's list again - ${runUrl}. Closed by the job.`
      );
      api(`/${number}`, 'PATCH', {
        state: 'closed',
        state_reason: 'completed',
      });
    }
    return `no difference; ${open.length} issues closed`;
  }
  const marker = markerOf(found);
  const isSame = (issue: Issue) => (issue.body ?? '').includes(marker);
  const { title, body } = issueText(found, runUrl);
  const existing = open[0] ?? issues.find((issue) => isSame(issue));
  if (existing === undefined) {
    const created = api('', 'POST', {
      title,
      body,
      labels: [LABEL],
      assignees: [ASSIGNEE],
    }) as Issue;
    return `opened #${created.number}`;
  }
  api(`/${existing.number}`, 'PATCH', { title, body, state: 'open' });
  if (!isSame(existing) || existing.state !== 'open') {
    comment(
      existing.number,
      `The table above is what differs now - ${runUrl}.`
    );
  }
  return `updated #${existing.number}`;
}

if (import.meta.main) {
  const { payers } = parseJson<{ payers: OurPayer[] }>(
    await Bun.file(RATES_FILE).text()
  );
  const found = differences(payers, await fetchPayerList());
  console.log(
    found.length === 0
      ? "rates.json matches Stedi's payer list."
      : found.map((one) => line(one)).join('\n')
  );
  if (process.argv[2] === '--issue') {
    console.log(
      syncIssue(
        found,
        issuesApi(process.env['GITHUB_REPOSITORY'] ?? ''),
        process.env['RUN_URL'] ?? ''
      )
    );
  }
}
