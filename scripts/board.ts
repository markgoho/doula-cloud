#!/usr/bin/env bun
// `bun scripts/board.ts > <file>`: every item on the DoulaCloud Project, as
// `gh project item-list --format json` prints it (#1341). That command
// returns the first items up to its `--limit` and says nothing about the
// rest, so this asks for the count first, and prints nothing when what came
// back is short. docs/agents/issue-tracker.md says when to run it and what it
// costs.
import { runOrThrow } from '../.claude/hooks/run.ts';
import { parseJson } from './parseJson.ts';

const PROJECT = ['5', '--owner', 'markgoho'];
// Room for the items other sessions add between the two reads.
const HEADROOM = 50;

interface Board {
  items: unknown[];
  totalCount: number;
}

/**
Runs `gh project item-list` with this limit and returns what it printed.
*/
export type List = (limit: number) => string;

/**
The whole board, as it was printed. Throws when an item is missing from it.
*/
export function readBoard(list: List, note: (line: string) => void): string {
  const { totalCount } = parseJson<Board>(list(1));
  const limit = totalCount + HEADROOM;
  note(
    `The board holds ${totalCount} items: this read costs about ${limit} GraphQL points.`
  );
  const raw = list(limit);
  const board = parseJson<Board>(raw);
  if (board.items.length < board.totalCount)
    throw new Error(
      `The board holds ${board.totalCount} items and only ${board.items.length} came back.`
    );
  return raw;
}

if (import.meta.main) {
  try {
    const raw = readBoard(
      (limit) =>
        runOrThrow([
          'gh',
          'project',
          'item-list',
          ...PROJECT,
          '--format',
          'json',
          '--limit',
          String(limit),
        ]),
      (line) => console.error(line)
    );
    process.stdout.write(raw);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
