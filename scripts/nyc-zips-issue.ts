#!/usr/bin/env bun
// `bun scripts/nyc-zips-issue.ts <report>`: turns the report nyc-zips.ts wrote
// into the one issue that carries a pending change to the NYC ZIP list, and
// closes it once trunk's list matches HUD's again (#3892). Run by nyc-zips.yml.
import { runOrThrow } from '../.claude/hooks/run.ts';
import type { Report } from './nyc-zips.ts';
import { parseJson } from './parseJson.ts';

const LABEL = 'nyc-zips';
const ASSIGNEE = 'markgoho';

type Pending = Exclude<Report, { status: 'same' }>;
type Changed = Extract<Report, { status: 'changed' }>;
type Issue = {
  number: number;
  state: string;
  state_reason: string | null;
  body: string | null;
};

const markerOf = (report: Pending) =>
  `<!-- ${LABEL}: ${report.status === 'changed' ? report.branch : report.reason} -->`;

const zipLine = (name: string, zips: string[]) =>
  `- **${name} (${zips.length}):** ${zips.join(', ') || 'none'}`;

function changeLines(report: Changed): string {
  return [
    zipLine('Added', report.added),
    zipLine('Removed', report.removed),
    ...report.splits.map((split) => `- **Crosses the city line:** ${split}`),
  ].join('\n');
}

function command(report: Changed, issue: number, repo: string): string {
  const body = [
    `Closes #${issue}`,
    `The NYC ZIP list from the HUD ${report.quarter} crosswalk.`,
    changeLines(report),
    ...(report.waits.length > 0
      ? ['A person agrees to this change before it merges.']
      : []),
  ].join('\n\n');
  const create = `gh pr create --repo ${repo} --base trunk --head ${report.branch} --title 'NYC ZIP list: HUD ${report.quarter} (#${issue})' --body '${body}'`;
  return report.waits.length > 0
    ? create
    : `${create} && ${mergeCommand(report, repo)}`;
}

const mergeCommand = (report: Changed, repo: string) =>
  `gh pr merge ${report.branch} --repo ${repo} --squash --auto`;

const fenced = (text: string) => `\`\`\`sh\n${text}\n\`\`\``;

function changedParts(report: Changed, issue: number, repo: string): string[] {
  const opens = `The new list is on the branch \`${report.branch}\`.`;
  const next =
    report.waits.length > 0
      ? [
          `**This change waits for a person**, because it can lower a rate or rests on a split ZIP:\n\n${report.waits.map((wait) => `- ${wait}`).join('\n')}`,
          `${opens} This command opens its pull request and does not queue the merge:`,
          fenced(command(report, issue, repo)),
          'Once you agree with the change, this merges it when the checks pass:',
          fenced(mergeCommand(report, repo)),
        ]
      : [
          `${opens} This command opens its pull request and merges it when the checks pass:`,
          fenced(command(report, issue, repo)),
        ];
  return [
    `HUD's **${report.quarter}** crosswalk gives a different NYC ZIP list from trunk's.`,
    changeLines(report),
    ...next,
    'To decline the change, close this issue as not planned. The job does not raise the same change again.',
  ];
}

export function issueText(
  report: Pending,
  issue: number,
  repo: string,
  runUrl: string
): { title: string; body: string } {
  const isWaiting = report.status === 'undecided' || report.waits.length > 0;
  const parts =
    report.status === 'changed'
      ? changedParts(report, issue, repo)
      : [
          `HUD's **${report.quarter}** crosswalk needs a decision before the NYC ZIP list can follow it. **This waits for a person**; trunk's list is unchanged.`,
          `- ${report.reason}`,
          'Decide it in `scripts/nyc-zips.ts`, then run the job again: `gh workflow run nyc-zips.yml`.',
        ];
  return {
    title: `The NYC ZIP list ${isWaiting ? 'needs a decision' : 'has new ZIPs'}: HUD ${report.quarter}`,
    body: [
      ...parts,
      'New York Medicaid pays the NYC rate for a Client whose ZIP is on this list. The rule is in `docs/environment.md`, "The NYC ZIP list".',
      `**Run:** ${runUrl}`,
      markerOf(report),
    ].join('\n\n'),
  };
}

export type Api = (endpoint: string, method: string, input?: object) => unknown;

/**
`api` calls the REST path under the repository's `issues`.
*/
export function syncIssue(
  report: Report,
  api: Api,
  repo: string,
  runUrl: string
): string {
  const comment = (issue: number, body: string) =>
    api(`/${issue}/comments`, 'POST', { body });
  const issues = api(
    `?labels=${LABEL}&creator=github-actions%5Bbot%5D&state=all&per_page=100`,
    'GET'
  ) as Issue[];
  const open = issues.filter((issue) => issue.state === 'open');

  if (report.status === 'same') {
    for (const { number } of open) {
      comment(
        number,
        `Trunk's list matches HUD's ${report.quarter} crosswalk - ${runUrl}. Closed by the job.`
      );
      api(`/${number}`, 'PATCH', {
        state: 'closed',
        state_reason: 'completed',
      });
    }
    return `no change; ${open.length} issues closed`;
  }

  const marker = markerOf(report);
  const isSame = (issue: Issue) => (issue.body ?? '').includes(marker);
  const declined = issues.find(
    (issue) => isSame(issue) && issue.state_reason === 'not_planned'
  );
  if (declined !== undefined) {
    return `#${declined.number} declined this change; nothing to do`;
  }
  const existing = open[0] ?? issues.find((issue) => isSame(issue));
  if (existing === undefined) {
    const created = api('', 'POST', {
      title: issueText(report, 0, repo, runUrl).title,
      body: `This issue is being written by ${runUrl}.\n\n${marker}`,
      labels: [LABEL],
      assignees: [ASSIGNEE],
    }) as Issue;
    const { body } = issueText(report, created.number, repo, runUrl);
    api(`/${created.number}`, 'PATCH', { body });
    return `opened #${created.number}`;
  }
  const { number } = existing;
  const { title, body } = issueText(report, number, repo, runUrl);
  api(`/${number}`, 'PATCH', { title, body, state: 'open' });
  if (!isSame(existing)) {
    comment(
      number,
      `The pending change is now a different one, and the description above has it - ${runUrl}. If a pull request is open for the earlier one, close it.`
    );
  } else if (existing.state !== 'open') {
    comment(
      number,
      `This change is still not on trunk, so the issue is open again - ${runUrl}. To decline it, close the issue as not planned.`
    );
  }
  return `updated #${number}`;
}

/**
The repository's `issues` REST path, through `gh`.
*/
export function issuesApi(repo: string): Api {
  return (endpoint, method, input) =>
    parseJson(
      runOrThrow(
        [
          'gh',
          'api',
          '--method',
          method,
          `repos/${repo}/issues${endpoint}`,
          ...(input === undefined ? [] : ['--input', '-']),
        ],
        input === undefined ? {} : { input: JSON.stringify(input) }
      )
    );
}

if (import.meta.main) {
  const [reportFile = ''] = process.argv.slice(2);
  const repo = process.env['GITHUB_REPOSITORY'] ?? '';
  const report = parseJson<Report>(await Bun.file(reportFile).text());
  console.log(
    syncIssue(report, issuesApi(repo), repo, process.env['RUN_URL'] ?? '')
  );
}
