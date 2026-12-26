import type { Contract, Spot } from './annotated.ts';
import type { Answer } from './answer.ts';
import { isSameDetail, TOPICS } from './details.ts';
import type { Topic } from './details.ts';

interface Range {
  readonly from: number;
  readonly to: number;
}

/**
What one answer got right and wrong on one contract. Shares run from 0 to 1.
*/
export interface Score {
  /**
  Words of the contract that would be missing, doubled or written over.
  */
  readonly lostWords: readonly string[];
  /**
  Real values of an earlier client that would reach the next one.
  */
  readonly leftOver: readonly string[];
  readonly sections: number;
  readonly paragraphs: number;
  readonly removed: number;
  readonly details: number;
  readonly topics: number;
  readonly wronglyMarked: readonly string[];
  /**
  Every other place the answer went wrong, for the person reading the run.
  */
  readonly notes: readonly string[];
}

const isOver = (range: Range, other: Range) =>
  range.from < other.to && range.to > other.from;
const share = (right: number, of: number) => (of === 0 ? 1 : right / of);
const words = (text: string) =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const squeezed = (text: string) => text.replaceAll(/\s+/g, ' ');

/**
The lines joined as one text, and where each begins in it.
*/
function joined(contract: Contract): { text: string; at: number[] } {
  const at: number[] = [];
  let text = '';
  for (const line of contract.lines) {
    if (text) text += ' ';
    at.push(text.length);
    text += line.text;
  }
  return { text, at };
}

function find(
  text: string,
  start: number,
  wanted: string,
  taken: readonly Range[]
): Range | undefined {
  const parts = wanted.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return undefined;
  const pattern = new RegExp(
    parts.map((part) => RegExp.escape(part)).join(String.raw`\s+`),
    'g'
  );
  pattern.lastIndex = start;
  for (let hit = pattern.exec(text); hit; hit = pattern.exec(text)) {
    const range = { from: hit.index, to: hit.index + hit[0].length };
    if (taken.every((other) => !isOver(range, other))) return range;
  }
  return undefined;
}

/**
What is left of a range once others are taken out of it.
*/
function outside(range: Range, others: readonly Range[]): Range[] {
  let left = [range];
  for (const other of others) {
    left = left.flatMap((piece) => [
      { from: piece.from, to: Math.min(piece.to, other.from) },
      { from: Math.max(piece.from, other.to), to: piece.to },
    ]);
    left = left.filter((piece) => piece.from < piece.to);
  }
  return left;
}

/**
A name, a date or an amount, rather than something to fill in.
*/
export const isRealValue = (text: string) =>
  /[\p{L}\p{N}]/u.test(text) && !/[_[\]{}<>«»☐]|\.{4}/u.test(text);

/**
"hours" left over from "72 hours" does no harm. "2026" does.
*/
const isHarmless = (text: string) => !/[\p{Lu}\p{N}_[\]{}<>«»☐$]/u.test(text);

const linesOf = (range: { first: number; last: number }) =>
  Array.from(
    { length: Math.max(0, range.last - range.first + 1) },
    (_, index) => range.first + index
  );

/**
Lines a section takes as its heading that aren't one, and aren't in its title.
*/
function swallowedBy(
  contract: Contract,
  section: Answer['sections'][number]
): string[] {
  const title = new Set(words(section.title));
  const last = section.first + section.heading_lines - 1;
  return linesOf({ first: section.first, last }).flatMap((line) => {
    const text = contract.lines[line - 1]?.text ?? '';
    const isHeading = contract.cuts.some(
      (cut) => cut.hasHeading && cut.line === line
    );
    const isInTitle = words(text).every((word) => title.has(word));
    return isHeading || isInTitle
      ? []
      : [`line ${line}, taken as a heading: ${text}`];
  });
}

function scoreLines(contract: Contract, answer: Answer) {
  const lost: string[] = [];
  const notes: string[] = [];
  const linesIn = (ranges: readonly { first: number; last: number }[]) =>
    ranges
      .flatMap((range) => linesOf(range))
      .filter((line) => line >= 1 && line <= contract.lines.length);
  const gone = new Set(linesIn(answer.remove));
  const shown = new Map<number, number>();
  const inSections = linesIn(answer.sections);
  for (const line of inSections) shown.set(line, (shown.get(line) ?? 0) + 1);

  let mustGo = 0;
  let went = 0;
  for (const [index, { text, removed }] of contract.lines.entries()) {
    const line = index + 1;
    if (removed) {
      mustGo += 1;
      if (gone.has(line) || !shown.has(line)) went += 1;
      else notes.push(`kept the ${removed} line ${line}: ${text}`);
    } else if (gone.has(line)) {
      lost.push(`line ${line}, removed: ${text}`);
    } else if (!shown.has(line)) {
      lost.push(`line ${line}, in no section: ${text}`);
    } else if ((shown.get(line) ?? 0) > 1) {
      lost.push(`line ${line}, in two sections: ${text}`);
    }
  }
  const swallowed = answer.sections.flatMap((section) =>
    swallowedBy(contract, section)
  );
  lost.push(...swallowed);
  return { lost, notes, gone, removed: share(went, mustGo) };
}

function scoreCuts(contract: Contract, answer: Answer) {
  const notes: string[] = [];
  const nextKept = (line: number) => {
    let at = line;
    while (contract.lines[at - 1]?.removed) at += 1;
    return at;
  };
  const got = new Set(
    answer.sections.map((section) => nextKept(section.first))
  );
  const allowed = new Set(contract.cuts.map((cut) => cut.line));
  const required = contract.cuts.filter((cut) => cut.required);
  const right = got.intersection(allowed);
  for (const line of got) {
    if (!allowed.has(line)) notes.push(`cut at line ${line}, inside a section`);
  }
  for (const cut of required) {
    if (!got.has(cut.line))
      notes.push(`no cut at line ${cut.line}: ${cut.title}`);
  }
  const precision = share(right.size, got.size);
  const recall = share(
    required.filter((cut) => got.has(cut.line)).length,
    required.length
  );
  const sum = precision + recall;
  return { notes, sections: sum === 0 ? 0 : (2 * precision * recall) / sum };
}

function scoreParagraphs(contract: Contract, answer: Answer) {
  const notes: string[] = [];
  const starts = new Set(answer.starts);
  const headings = new Set(
    contract.cuts.filter((cut) => cut.hasHeading).map((cut) => cut.line)
  );
  let judged = 0;
  let right = 0;
  for (const [index, line] of contract.lines.entries()) {
    const at = index + 1;
    if (line.removed || line.starts === 'either' || headings.has(at)) continue;
    judged += 1;
    if (starts.has(at) === (line.starts === 'yes')) right += 1;
    else if (line.starts === 'yes') notes.push(`line ${at} runs on from above`);
    else notes.push(`line ${at} breaks a sentence`);
  }
  return { notes, paragraphs: share(right, judged) };
}

function scoreDetails(
  contract: Contract,
  answer: Answer,
  gone: ReadonlySet<number>
) {
  const { text, at } = joined(contract);
  const notes: string[] = [];
  const lost: string[] = [];
  const leftOver: string[] = [];
  const wronglyMarked: string[] = [];
  const say = (range: Range) => squeezed(text.slice(range.from, range.to));
  const rangeOf = (spot: Spot): Range => {
    const from = (at[spot.line - 1] ?? 0) + spot.from;
    return { from, to: from + spot.text.length };
  };

  const marked: (Range & { detail: Answer['spots'][number]['detail'] })[] = [];
  for (const spot of answer.spots) {
    if (gone.has(spot.line)) continue;
    const range = find(
      text,
      at[spot.line - 1] ?? text.length,
      spot.text,
      marked
    );
    if (range) marked.push({ ...range, detail: spot.detail });
    else notes.push(`"${spot.text}" isn't at line ${spot.line}`);
  }

  const expected = contract.spots.filter((spot) => spot.detail !== 'not');
  const traps = contract.spots.filter((spot) => spot.detail === 'not');

  let found = 0;
  for (const spot of expected) {
    const range = rangeOf(spot);
    const over = marked.filter((mark) => isOver(mark, range));
    const left = outside(range, over);
    const isCovered =
      over.length > 0 && left.every((piece) => isHarmless(say(piece)));
    const { detail } = spot;
    if (
      isCovered &&
      detail !== 'not' &&
      over.every((mark) => isSameDetail(detail, mark.detail))
    ) {
      found += 1;
      continue;
    }
    const where = `line ${spot.line}, ${detail}: ${spot.text}`;
    if (isCovered) {
      notes.push(`${where}, taken as ${over.map((m) => m.detail).join(', ')}`);
    } else {
      notes.push(`${where}, missed`);
      if (isRealValue(spot.text)) leftOver.push(where);
    }
  }

  const right = expected.map((spot) => rangeOf(spot));
  for (const mark of marked) {
    if (right.some((range) => isOver(mark, range))) {
      const extra = outside(mark, right)
        .map((piece) => say(piece))
        .filter((each) => words(each).length > 0);
      if (extra.length > 0)
        lost.push(`written over with ${mark.detail}: ${extra.join(' ... ')}`);
      continue;
    }
    const isTrap = traps.some((spot) => isOver(mark, rangeOf(spot)));
    wronglyMarked.push(
      `${say(mark)} as ${mark.detail}${isTrap ? ' (the same for every client)' : ''}`
    );
  }
  return {
    notes,
    lost,
    leftOver,
    wronglyMarked,
    details: share(found, expected.length),
  };
}

function scoreTopics(contract: Contract, answer: Answer) {
  const isCovered = (topic: Topic) => answer.covers[topic];
  const judged = TOPICS.filter((topic) => !contract.unsure.includes(topic));
  const wrong = judged.filter(
    (topic) => isCovered(topic) === contract.missing.includes(topic)
  );
  return {
    notes: wrong.map((topic) =>
      isCovered(topic)
        ? `said ${topic} is covered, and it isn't`
        : `said ${topic} is missing, and it isn't`
    ),
    topics: 1 - wrong.length / judged.length,
  };
}

export function score(contract: Contract, answer: Answer): Score {
  const lines = scoreLines(contract, answer);
  const cuts = scoreCuts(contract, answer);
  const paragraphs = scoreParagraphs(contract, answer);
  const details = scoreDetails(contract, answer, lines.gone);
  const topics = scoreTopics(contract, answer);
  return {
    lostWords: [...lines.lost, ...details.lost],
    leftOver: details.leftOver,
    sections: cuts.sections,
    paragraphs: paragraphs.paragraphs,
    removed: lines.removed,
    details: details.details,
    topics: topics.topics,
    wronglyMarked: details.wronglyMarked,
    notes: [
      ...lines.notes,
      ...cuts.notes,
      ...paragraphs.notes,
      ...details.notes,
      ...topics.notes,
    ],
  };
}

/**
The right answer to a contract, for proving the set and the scoring.
*/
export function rightAnswer(contract: Contract): Answer {
  const kept = contract.cuts.filter((cut) => cut.required);
  return {
    starts: contract.lines.flatMap((line, index) =>
      line.starts === 'yes' ? [index + 1] : []
    ),
    remove: contract.lines.flatMap((line, index) =>
      line.removed
        ? [{ first: index + 1, last: index + 1, why: line.removed }]
        : []
    ),
    sections: kept.map((cut, index) => ({
      title: cut.title,
      first: cut.line,
      last: (kept[index + 1]?.line ?? contract.lines.length + 1) - 1,
      heading_lines: cut.hasHeading ? 1 : 0,
    })),
    spots: contract.spots.flatMap(({ line, text, detail }) =>
      detail === 'not' ? [] : [{ line, text, detail, ask: '' }]
    ),
    covers: Object.fromEntries(
      TOPICS.map((topic) => [topic, !contract.missing.includes(topic)])
    ) as Answer['covers'],
  };
}
