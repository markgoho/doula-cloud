#!/usr/bin/env bun
// `bun scripts/help-first-read.ts <out.json>`: the first read of the daily run
// that keeps Help true (#4680, ADR-0087). A small model reads each commit from
// the marker to the newest on trunk beside all of Help, and says which lines
// may now be false and what a reader may miss. It is allowed to flag too much:
// the edit that follows drops what doesn't hold.
//
// It stops at LIMIT_USD a day, across runs, and at a model error, and in both
// cases never in the middle of a commit: `readUpTo` in what it writes is the
// last commit it read whole, and the marker (help-marker.ts) can't move past
// it. It exits 1 on a model error; what it read before that still counts, and
// so does what a stopped run spent. A commit too long for a whole day's limit
// is flagged as unread, for a person or the edit to read.
//
// `--from <commit>` and `--to <commit>` read another range, and `--help-text
// <file>` reads another Help, with "<id> [readers] text" lines. With --from the
// marker issue is neither read nor written, so this is how to try it by hand.
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { parseArgs } from 'node:util'; // node-import:ignore: parseArgs; Bun has no argument parser
import { commitsBetween, gitIn, readChange, type Git } from './help-changes.ts';
import {
  gitHub,
  recordRead,
  requireMarker,
  spentToday,
  today,
  type GitHub,
} from './help-marker.ts';
import {
  ceiling,
  messages,
  openRouter,
  type Ask,
  type Flagged,
} from './help-model.ts';
import { helpText } from './help-text.ts';

export const LIMIT_USD = 1;

export type Result = {
  from: string;
  to: string;
  readUpTo: string;
  read: number;
  // Commits with nothing in them that Help could be wrong about.
  passedOver: number;
  usd: number;
  stopped: 'at the end' | 'at the daily limit' | 'at an error';
  detail: string;
  flagged: (Flagged & {
    commit: string;
    subject: string;
    earlier: string[];
    // Too long to read within a day's limit, so nobody has read it yet.
    isUnread?: true;
  })[];
};
/**
Reads the commits in order, and stops before one it can't finish. `keep` gets
where it stands after every answer that cost something.
*/
export async function readCommits(
  {
    from,
    to,
    help,
    spent,
    keep = () => {},
  }: {
    from: string;
    to: string;
    help: string;
    spent: number;
    keep?: (soFar: Readonly<Result>) => void;
  },
  git: Git,
  ask: Ask,
  log: (line: string) => void = console.error
): Promise<Result> {
  const result: Result = {
    from,
    to,
    readUpTo: from,
    read: 0,
    passedOver: 0,
    usd: 0,
    stopped: 'at the end',
    detail: '',
    flagged: [],
  };
  for (const commit of commitsBetween(git, from, to)) {
    const change = readChange(git, commit);
    if (change === null) {
      result.passedOver += 1;
      result.readUpTo = commit;
      continue;
    }
    const { subject } = change;
    const parts = messages(change);
    // Twice, because a call that fails is made once more.
    const most = parts.reduce((sum, part) => sum + 2 * ceiling(help, part), 0);
    const earlier = change.earlier.map((each) => each.commit);
    if (most > LIMIT_USD) {
      // Waiting for tomorrow would stop here every day.
      result.readUpTo = commit;
      result.flagged.push({
        commit,
        subject,
        earlier,
        falseLines: [],
        missing: [],
        why: `Not read: at up to $${most.toFixed(2)} it is too long for a day's $${LIMIT_USD}. Read it yourself.`,
        isUnread: true,
      });
      log(`${commit.slice(0, 9)} UNREAD   ${subject}`);
      continue;
    }
    if (spent + result.usd + most > LIMIT_USD) {
      result.stopped = 'at the daily limit';
      result.detail = `${commit} could cost $${most.toFixed(4)}, and $${(spent + result.usd).toFixed(4)} of $${LIMIT_USD} is spent today`;
      return result;
    }
    const found: Flagged[] = [];
    for (const part of parts) {
      const answer = await ask(help, part);
      result.usd += answer.usd;
      keep(result);
      if ('error' in answer) {
        result.stopped = 'at an error';
        result.detail = `${commit}: ${answer.error}`;
        return result;
      }
      found.push(answer.flagged);
    }
    result.read += 1;
    result.readUpTo = commit;
    const falseLines = found.flatMap((each) => each.falseLines);
    const missing = found.flatMap((each) => each.missing);
    const isFlagged = falseLines.length > 0 || missing.length > 0;
    log(
      `${commit.slice(0, 9)} ${isFlagged ? 'FLAGGED' : 'nothing'}  ${subject}`
    );
    if (isFlagged) {
      result.flagged.push({
        commit,
        subject,
        earlier,
        falseLines,
        missing,
        why: found.map(({ why }) => why).join(' '),
      });
    }
  }
  return result;
}

export const summary = (result: Result): string =>
  [
    `Read ${result.read} commits for $${result.usd.toFixed(4)}, passed over ${result.passedOver}, flagged ${result.flagged.length}.`,
    `Stopped ${result.stopped}${result.detail === '' ? '' : ` (${result.detail})`}.`,
    `Last commit read: ${result.readUpTo}`,
  ].join('\n');

/**
The daily read: from the marker, within what is left of the day's limit, and kept on the marker issue.
*/
export async function dailyRead(
  { to, help, day }: { to: string; help: string; day: string },
  git: Git,
  ask: Ask,
  github: GitHub,
  log?: (line: string) => void
): Promise<Result> {
  const marker = requireMarker(github);
  const spent = spentToday(marker, day);
  const keep = ({ readUpTo, usd }: Readonly<Result>) => {
    recordRead(github, { readUpTo, spentUsd: spent + usd }, day);
  };
  const result = await readCommits(
    { from: marker.covered, to, help, spent, keep },
    git,
    ask,
    log
  );
  keep(result);
  return result;
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      from: { type: 'string' },
      to: { type: 'string', default: 'origin/trunk' },
      'help-text': { type: 'string' },
    },
  });
  const [out] = positionals;
  if (out === undefined) {
    throw new Error(
      'Usage: bun scripts/help-first-read.ts <out.json> [--from <commit>] [--to <commit>] [--help-text <file>]'
    );
  }
  const git = gitIn(path.join(import.meta.dir, '..'));
  const commitOf = (name: string) =>
    git('rev-parse', '--verify', `${name}^0`).trim();
  const ask = openRouter(
    process.env['OPENROUTER_API_KEY'] ?? 'set-by-the-proxy'
  );
  const help =
    values['help-text'] === undefined
      ? await helpText()
      : await Bun.file(values['help-text']).text();
  if (values.to === 'origin/trunk') git('fetch', '--quiet', 'origin', 'trunk');
  const to = commitOf(values.to);
  const result =
    values.from === undefined
      ? await dailyRead({ to, help, day: today() }, git, ask, gitHub())
      : await readCommits(
          { from: commitOf(values.from), to, help, spent: 0 },
          git,
          ask
        );
  await Bun.write(out, `${JSON.stringify(result, null, 2)}\n`);
  console.log(summary(result));
  if (result.stopped === 'at an error') process.exitCode = 1;
}
