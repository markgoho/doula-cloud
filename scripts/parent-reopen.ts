#!/usr/bin/env bun
// `bun scripts/parent-reopen.ts`: reopens an issue that was closed while a
// sub-issue of it is still open, and says which (#1760). Run by
// parent-reopen.yml when an issue closes. A `Closes #N` in a merged pull
// request closes a parent on GitHub, where no local hook sees it. The rule is
// in docs/agents/issue-tracker.md.
import { runOrThrow } from '../.claude/hooks/run.ts';
import { parseJson } from './parseJson.ts';

export interface SubIssue {
  number: number;
  title: string;
  state: string;
}

export interface Closed {
  number: number;
  stateReason: string | null;
}

const PAGE = 100;

/**
Runs `gh api` with these arguments and returns what it printed.
*/
export type Api = (...arguments_: string[]) => string;

/**
The numbers of the open sub-issues, after reopening `issue` when there are any.
*/
export function reopenParent(repo: string, issue: Closed, api: Api): number[] {
  // Dropping a parent, or closing it as a duplicate, is a decision about it.
  // What becomes of its children is a separate one.
  if (issue.stateReason !== 'completed') return [];

  const open: SubIssue[] = [];
  for (let page = 1; ; page++) {
    const found = parseJson<SubIssue[]>(
      api(
        `repos/${repo}/issues/${issue.number}/sub_issues?per_page=${PAGE}&page=${page}`
      )
    );
    open.push(...found.filter((child) => child.state === 'open'));
    if (found.length < PAGE) break;
  }
  if (open.length === 0) return [];

  const path = `repos/${repo}/issues/${issue.number}`;
  api('--method', 'PATCH', path, '-f', 'state=open');
  const body = [
    `Reopened: a parent stays open until every sub-issue is closed ([the rule](https://github.com/${repo}/blob/trunk/docs/agents/issue-tracker.md#a-parent-stays-open-until-every-sub-issue-is-closed)). Still open:`,
    '',
    ...open.map((child) => `- #${child.number}`),
    '',
    'To drop this issue and leave its sub-issues open, close it as "Not planned".',
  ].join('\n');
  api('--method', 'POST', `${path}/comments`, '-f', `body=${body}`);
  return open.map((child) => child.number);
}

if (import.meta.main) {
  const { REPO, ISSUE, STATE_REASON } = process.env;
  if (!REPO || !ISSUE) throw new Error('REPO and ISSUE must be set');
  const open = reopenParent(
    REPO,
    { number: Number(ISSUE), stateReason: STATE_REASON || null },
    (...arguments_) => runOrThrow(['gh', 'api', ...arguments_])
  );
  console.log(
    open.length === 0
      ? `#${ISSUE} stays closed.`
      : `Reopened #${ISSUE}: ${open.map((number) => `#${number}`).join(', ')} still open.`
  );
}
