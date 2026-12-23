#!/usr/bin/env bun
// `bun scripts/claim-differences.ts <file>`: reads what the API answered to
// /api/internal/claims/recurring-differences and keeps one issue for each set
// of rules a payer's payments speak against (#3703). Run each week by
// claim-differences.yml. docs/environment.md, "Payments compared with the
// rules", has the rest.
import { issuesApi, type Api } from './nyc-zips-issue.ts';
import { parseJson } from './parseJson.ts';

const LABEL = 'claim-differences';
const ASSIGNEE = 'markgoho';

type Amount = {
  region: string;
  expectedCents?: number;
  settledCents: number;
  atLeast?: boolean;
  codes: string[];
  claims: number;
};
export type Difference = {
  payerId: string;
  payerName: string;
  procedureCode: string;
  compared: string;
  rules: { id: string; rule: string }[];
  claims: number;
  practices: number;
  lastOn: string;
  amounts: Amount[];
};
export type Differences = {
  since: string;
  lines: number;
  cannotTell: number;
  noRule: number;
  recurring: Difference[];
};
type Issue = {
  number: number;
  state: string;
  state_reason: string | null;
  closed_at: string | null;
  body: string | null;
};

export function parseDifferences(text: string): Differences {
  const found = parseJson<Partial<Differences>>(text);
  if (typeof found.lines !== 'number' || !Array.isArray(found.recurring)) {
    throw new TypeError('The API answered with another shape.');
  }
  return found as Differences;
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const direction = ({ compared }: Difference) =>
  compared === 'paid_more' ? 'more' : 'less';

export const markerOf = (one: Difference) =>
  `<!-- ${LABEL}: ${one.payerId} ${one.procedureCode} ${one.compared} ${one.rules.map(({ id }) => id).join(',')} -->`;

export function issueText(
  one: Difference,
  since: string,
  runUrl: string
): { title: string; body: string } {
  const [first] = one.rules;
  return {
    title: `${one.payerName} pays ${direction(one)} than rule ${first?.id ?? ''} says for ${one.procedureCode}`,
    body: [
      `${one.payerName} settled ${one.procedureCode} for ${direction(one)} than expected on ${one.claims} Claims in ${one.practices} ${one.practices === 1 ? 'Practice' : 'Practices'} since ${since}, last on ${one.lastOn}.`,
      `**The rules this speaks against**, in \`api/internal/payerrates/rules.json\`:\n\n${one.rules.map(({ id, rule }) => `- **${id}**: ${rule}`).join('\n')}`,
      [
        '| Region | Expected | Settled | Codes | Claims |',
        '| --- | --- | --- | --- | --- |',
        ...one.amounts.map(
          ({ region, expectedCents, settledCents, atLeast, codes, claims }) =>
            `| ${region} | ${expectedCents === undefined ? 'not known' : dollars(expectedCents)} | ${atLeast === true ? 'at least ' : ''}${dollars(settledCents)} | ${codes.join(', ') || 'none'} | ${claims} |`
        ),
      ].join('\n'),
      '"Settled" is what the payer paid and what it left to the Client. "At least" is a line paid its whole charge, so the payer\'s rate can be higher.',
      "**To fix it:** read the rule's source again. If the rule is wrong, correct it, its quote and its facts in `rates.json`. If the payer is wrong, close this issue as not planned, and it stays closed. An issue closed as completed opens again only for a payment that arrives after that day.",
      `**Run:** ${runUrl}`,
      markerOf(one),
    ].join('\n\n'),
  };
}

function isSettled(issue: Issue, one: Difference): boolean {
  if (issue.state === 'open') return false;
  return (
    issue.state_reason === 'not_planned' ||
    one.lastOn <= (issue.closed_at ?? '').slice(0, 10)
  );
}

export function syncIssues(
  { recurring, since }: Differences,
  api: Api,
  runUrl: string
): string[] {
  const issues = api(
    `?labels=${LABEL}&creator=github-actions%5Bbot%5D&state=all&per_page=100`,
    'GET'
  ) as Issue[];
  const done: string[] = [];
  const kept = new Set<number>();
  for (const one of recurring) {
    const marker = markerOf(one);
    const existing = issues.find((issue) =>
      (issue.body ?? '').includes(marker)
    );
    const text = issueText(one, since, runUrl);
    if (existing === undefined) {
      const created = api('', 'POST', {
        ...text,
        labels: [LABEL],
        assignees: [ASSIGNEE],
      }) as Issue;
      done.push(`opened #${created.number}`);
      continue;
    }
    kept.add(existing.number);
    if (isSettled(existing, one)) {
      done.push(`left #${existing.number} closed`);
      continue;
    }
    api(`/${existing.number}`, 'PATCH', { ...text, state: 'open' });
    done.push(`updated #${existing.number}`);
  }
  for (const { number, state } of issues) {
    if (state !== 'open' || kept.has(number)) continue;
    api(`/${number}/comments`, 'POST', {
      body: `The last 90 days no longer show this difference - ${runUrl}. Closed by the job.`,
    });
    api(`/${number}`, 'PATCH', { state: 'closed', state_reason: 'completed' });
    done.push(`closed #${number}`);
  }
  return done;
}

export const summary = (found: Differences): string =>
  [
    `Lines settled since ${found.since}: ${found.lines}`,
    `Cannot tell, because the charge is no more than the expected amount or no amount is on file: ${found.cannotTell}`,
    `Denied for a reason no rule answers for: ${found.noRule}`,
    `Recurring differences: ${found.recurring.length}`,
  ].join('\n');

if (import.meta.main) {
  const [file = ''] = process.argv.slice(2);
  const found = parseDifferences(await Bun.file(file).text());
  console.log(summary(found));
  const done = syncIssues(
    found,
    issuesApi(process.env['GITHUB_REPOSITORY'] ?? ''),
    process.env['RUN_URL'] ?? ''
  );
  if (done.length > 0) console.log(done.join('\n'));
}
