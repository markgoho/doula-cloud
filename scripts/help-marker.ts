#!/usr/bin/env bun
// `bun scripts/help-marker.ts read | start <commit> | move <commit>`: how far
// Help has followed trunk (#4679, ADR-0087), kept in the body of one standing
// issue.
//
// This repository is public, so the issue counts only when the founder's
// account opened it and it has the label, which a stranger can't add. Nothing
// reads its comments. The issue also holds how far the last first read got,
// and the marker never moves past that.
import { issuesApi, type Api } from './nyc-zips-issue.ts';
import { runOrThrow } from '../.claude/hooks/run.ts';
import { parseJson } from './parseJson.ts';

export const LABEL = 'help-marker';
export const FOUNDER = 'markgoho';
const TITLE = 'How far Help has followed the app';

export type State = {
  // The last commit Help is up to date with, and the day the marker moved.
  covered: string;
  movedOn: string;
  // The last commit the newest first read got to.
  readUpTo: string;
  // What the first read has spent, and on which day.
  spentUsd: number;
  spentOn: string;
};
export type Marker = State & { issue: number };
type Issue = {
  number: number;
  body: string | null;
  user: { login: string } | null;
  pull_request?: unknown;
};
export type Comparison = { status: string; ahead_by: number };
export type GitHub = {
  issues: Api;
  /**
  How `head` stands to `base`, as GitHub's compare answers it.
  */
  compare: (base: string, head: string) => Comparison;
};

export const today = (now = new Date()): string =>
  now.toISOString().slice(0, 10);

export function render(state: State): string {
  return [
    'Help on doula.cloud matches the app up to the commit below. The daily run that keeps Help true reads this and moves it, so leave it open and leave these lines as they are. A comment here changes nothing.',
    [
      `- Covered: \`${state.covered}\``,
      `- Moved on: ${state.movedOn}`,
      `- First read got to: \`${state.readUpTo}\``,
      `- First read spent: $${state.spentUsd.toFixed(4)} on ${state.spentOn}`,
    ].join('\n'),
  ].join('\n\n');
}

const LINES = new RegExp(
  [
    '^- Covered: `(?<covered>[0-9a-f]{40})`',
    String.raw`- Moved on: (?<movedOn>\d{4}-\d{2}-\d{2})`,
    '- First read got to: `(?<readUpTo>[0-9a-f]{40})`',
    String.raw`- First read spent: \$(?<spentUsd>\d+\.\d{4}) on (?<spentOn>\d{4}-\d{2}-\d{2})$`,
  ].join('\n'),
  'gm'
);

export function parse(body: string): State {
  // An edit made on github.com saves CRLF.
  const found = body.replaceAll('\r\n', '\n').matchAll(LINES).toArray();
  const groups = found[0]?.groups;
  if (groups === undefined || found.length !== 1) {
    throw new Error('the marker issue does not hold its four lines once');
  }
  return {
    ...(groups as Omit<State, 'spentUsd'>),
    spentUsd: Number(groups['spentUsd']),
  };
}

export function readMarker({ issues }: GitHub): Marker | null {
  const found = issues(
    `?labels=${LABEL}&creator=${FOUNDER}&state=open&per_page=100`,
    'GET'
  ) as Issue[];
  const [one, ...others] = found.filter(
    ({ user, pull_request }) =>
      user?.login === FOUNDER && pull_request === undefined
  );
  if (one === undefined) return null;
  if (others.length > 0) {
    throw new Error(
      `more than one open ${LABEL} issue: ${[one, ...others].map(({ number }) => `#${number}`).join(', ')}`
    );
  }
  return { issue: one.number, ...parse(one.body ?? '') };
}

export function requireMarker(github: GitHub): Marker {
  const marker = readMarker(github);
  if (marker === null) throw new Error(`there is no open ${LABEL} issue`);
  return marker;
}

const isAtOrAfter = (github: GitHub, base: string, head: string) =>
  ['ahead', 'identical'].includes(github.compare(base, head).status);

function requireSha(commit: string): void {
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error(`"${commit}" is not a whole commit id`);
  }
}

export function startMarker(
  github: GitHub,
  commit: string,
  day: string
): number {
  requireSha(commit);
  const existing = readMarker(github);
  if (existing !== null) {
    throw new Error(`the marker already exists: #${existing.issue}`);
  }
  if (!isAtOrAfter(github, commit, 'trunk')) {
    throw new Error(`${commit} is not on trunk`);
  }
  const { number } = github.issues('', 'POST', {
    title: TITLE,
    body: render({
      covered: commit,
      movedOn: day,
      readUpTo: commit,
      spentUsd: 0,
      spentOn: day,
    }),
    labels: [LABEL],
  }) as { number: number };
  return number;
}

function save(github: GitHub, { issue, ...state }: Marker): void {
  github.issues(`/${issue}`, 'PATCH', { body: render(state) });
}

/**
Moves the marker on, or gives it today's date where it is.
*/
export function moveMarker(github: GitHub, commit: string, day: string): void {
  requireSha(commit);
  const marker = requireMarker(github);
  if (!isAtOrAfter(github, marker.covered, commit)) {
    throw new Error(`the marker is at ${marker.covered} and never goes back`);
  }
  if (!isAtOrAfter(github, commit, marker.readUpTo)) {
    throw new Error(`the first read only got to ${marker.readUpTo}`);
  }
  save(github, { ...marker, covered: commit, movedOn: day });
}

/**
Keeps what a first read spent, and how far it got.
*/
export function recordRead(
  github: GitHub,
  read: Pick<State, 'readUpTo' | 'spentUsd'>,
  day: string
): void {
  save(github, { ...requireMarker(github), ...read, spentOn: day });
}

export const spentToday = (state: State, day: string): number =>
  state.spentOn === day ? state.spentUsd : 0;

export function gitHub(
  repo = process.env['GITHUB_REPOSITORY'] ?? 'markgoho/doula-cloud'
): GitHub {
  return {
    issues: issuesApi(repo),
    // The second page leaves out the changed files, which the first carries.
    compare: (base, head) =>
      parseJson<Comparison>(
        runOrThrow([
          'gh',
          'api',
          `repos/${repo}/compare/${base}...${head}?per_page=1&page=2`,
        ])
      ),
  };
}

export function main(
  [command, commit = '']: string[],
  github: GitHub,
  day: string
): string {
  switch (command) {
    case 'read': {
      return JSON.stringify(requireMarker(github), null, 2);
    }
    case 'start': {
      return `opened #${startMarker(github, commit, day)}`;
    }
    case 'move': {
      moveMarker(github, commit, day);
      return `Help is covered up to ${commit}`;
    }
    default: {
      throw new Error(
        'Usage: bun scripts/help-marker.ts read | start <commit> | move <commit>'
      );
    }
  }
}

if (import.meta.main) {
  console.log(main(process.argv.slice(2), gitHub(), today()));
}
