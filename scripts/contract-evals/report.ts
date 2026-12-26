import type { Contract } from './annotated.ts';
import { isAnswer } from './answer.ts';
import { score } from './score.ts';
import type { Score } from './score.ts';

/**
One call to a model, kept as it came back so it can be scored again.
*/
export interface Call {
  readonly contract: string;
  readonly answer?: unknown;
  readonly error?: string;
  readonly seconds: number;
  readonly usd: number;
}

type ShareName = 'sections' | 'paragraphs' | 'removed' | 'details' | 'topics';

/**
Proposed on #4593. A change to a number here is a decision, not a fix.
*/
export const BAR = {
  sections: 0.95,
  paragraphs: 0.97,
  removed: 0.95,
  details: 0.95,
  topics: 0.95,
  wronglyMarked: 1,
  seconds: 15,
  usd: 0.05,
  isHeldOutGap: 0.03,
} as const;

const SHARES: readonly (readonly [ShareName, string])[] = [
  ['sections', 'Sections cut in the right place'],
  ['paragraphs', 'Paragraphs and list items kept'],
  ['removed', 'Signature and page lines taken out'],
  ['details', 'Details found'],
  ['topics', 'Missing topics named'],
];

export interface Check {
  readonly name: string;
  readonly result: string;
  readonly bar: string;
  readonly isMet: boolean;
}

export interface Report {
  readonly checks: readonly Check[];
  readonly means: Readonly<Record<ShareName, number>>;
  readonly went: readonly string[];
}

const mean = (values: readonly number[]) =>
  values.length === 0
    ? 0
    : values.reduce((sum, value) => sum + value, 0) / values.length;
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

function slowest(calls: readonly Call[]): number {
  const seconds = calls.map((call) => call.seconds).toSorted((a, b) => a - b);
  return seconds[Math.ceil(seconds.length * 0.95) - 1] ?? 0;
}

function shareCheck(
  scores: readonly Score[],
  [key, name]: readonly [ShareName, string]
): Check {
  const values = scores.map((each) => each[key]);
  const result = mean(values);
  const worst = values.length === 0 ? 0 : Math.min(...values);
  return {
    name,
    result: `${percent(result)}, worst ${percent(worst)}`,
    bar: `at least ${percent(BAR[key])}`,
    isMet: result >= BAR[key],
  };
}

const none = (name: string, count: number): Check => ({
  name,
  result: String(count),
  bar: '0 in every answer',
  isMet: count === 0,
});

export function report(
  contracts: readonly Contract[],
  calls: readonly Call[]
): Report {
  const scores: Score[] = [];
  const went: string[] = [];
  let unusable = 0;
  for (const call of calls) {
    const contract = contracts.find((each) => each.id === call.contract);
    if (!contract) throw new Error(`no contract called ${call.contract}`);
    if (!isAnswer(call.answer)) {
      unusable += 1;
      went.push(`${contract.id}: ${call.error ?? 'not the answer asked for'}`);
      continue;
    }
    const got = score(contract, call.answer);
    scores.push(got);
    went.push(
      ...got.lostWords.map((each) => `${contract.id}: LOST ${each}`),
      ...got.leftOver.map((each) => `${contract.id}: LEFT OVER ${each}`),
      ...got.wronglyMarked.map((each) => `${contract.id}: marked ${each}`),
      ...got.notes.map((each) => `${contract.id}: ${each}`)
    );
  }

  const extra = mean(scores.map((each) => each.wronglyMarked.length));
  const seconds = slowest(calls);
  const usd = mean(calls.map((call) => call.usd));
  const lost = scores.reduce((sum, each) => sum + each.lostWords.length, 0);
  const left = scores.reduce((sum, each) => sum + each.leftOver.length, 0);
  return {
    checks: [
      none('Answers that could not be used', unusable),
      none('Places where words are lost, doubled or written over', lost),
      none("An earlier client's details left in", left),
      ...SHARES.map((each) => shareCheck(scores, each)),
      {
        name: 'Words wrongly marked as a detail, for each contract',
        result: extra.toFixed(1),
        bar: `at most ${BAR.wronglyMarked}`,
        isMet: extra <= BAR.wronglyMarked,
      },
      {
        name: 'Time that 19 of 20 answers come in under',
        result: `${seconds.toFixed(1)} s`,
        bar: `under ${BAR.seconds} s`,
        isMet: seconds < BAR.seconds,
      },
      {
        name: 'Cost of one contract',
        result: `$${usd.toFixed(4)}`,
        bar: `under $${BAR.usd}`,
        isMet: usd < BAR.usd,
      },
    ],
    means: Object.fromEntries(
      SHARES.map(([key]) => [key, mean(scores.map((each) => each[key]))])
    ) as Report['means'],
    went,
  };
}

/**
Held-out contracts much worse than the open ones mean the set was learned.
*/
export function gapCheck(open: Report, held: Report): Check {
  const gap = Math.max(
    ...SHARES.map(([key]) => open.means[key] - held.means[key])
  );
  return {
    name: 'Furthest the held-out contracts fall behind',
    result: `${(gap * 100).toFixed(1)} points`,
    bar: `at most ${(BAR.isHeldOutGap * 100).toFixed(0)} points`,
    isMet: gap <= BAR.isHeldOutGap,
  };
}

export function printed(title: string, checks: readonly Check[]): string {
  const rows = checks.map(
    (check) =>
      `  ${check.isMet ? 'met   ' : 'MISSED'}  ${check.name}: ${check.result} (${check.bar})`
  );
  return [title, ...rows].join('\n');
}
