import { DETAILS, REASONS, TOPICS } from './details.ts';
import type { Detail, Reason, Topic } from './details.ts';

export interface Spot {
  readonly line: number;
  readonly from: number;
  readonly text: string;
  /**
  `not` marks words that look like a detail and are the same for every client.
  */
  readonly detail: Detail | 'not';
}

export interface Line {
  readonly text: string;
  readonly starts: 'yes' | 'no' | 'either';
  readonly removed?: Reason;
}

export interface Cut {
  readonly line: number;
  readonly title: string;
  readonly required: boolean;
  readonly hasHeading: boolean;
}

/**
One test contract. Lines are counted from 1, as the model is shown them.
*/
export interface Contract {
  readonly id: string;
  readonly kind: string;
  readonly hard: string;
  readonly isHeldOut: boolean;
  readonly missing: readonly Topic[];
  /**
  Topics where a fair reader could say yes or no. They aren't scored.
  */
  readonly unsure: readonly Topic[];
  readonly lines: readonly Line[];
  readonly cuts: readonly Cut[];
  readonly spots: readonly Spot[];
}

const LINE = /^(#\?|#|>|~|x (?:signature|sign|page|note)| ) (.*)$/;
const STARTS: Readonly<Record<string, Line['starts']>> = {
  '~': 'either',
  ' ': 'no',
};
const SPOT = /⟦([a-z_]+):([^⟧]*)⟧/g;

function isOneOf<T extends string>(
  list: readonly T[],
  value: string
): value is T {
  return (list as readonly string[]).includes(value);
}

function readHeader(id: string, text: string): Map<string, string> {
  const fields = new Map<string, string>();
  for (const row of text.trim().split('\n')) {
    const colon = row.indexOf(':');
    if (colon === -1) throw new Error(`${id}: "${row}" is not a header line`);
    fields.set(row.slice(0, colon), row.slice(colon + 1).trim());
  }
  return fields;
}

function readTopics(id: string, text: string): Topic[] {
  const topics = text.split(',').map((topic) => topic.trim());
  return topics.filter(Boolean).map((topic) => {
    if (!isOneOf(TOPICS, topic)) {
      throw new Error(`${id}: "${topic}" is not a topic`);
    }
    return topic;
  });
}

function readReason(mark: string): Reason | undefined {
  if (!mark.startsWith('x ')) return undefined;
  const reason = mark.slice(2);
  if (reason === 'sign') return 'signature';
  return isOneOf(REASONS, reason) ? reason : undefined;
}

function readSpots(
  id: string,
  line: number,
  marked: string
): { text: string; spots: Spot[] } {
  const spots: Spot[] = [];
  let text = '';
  let read = 0;
  for (const match of marked.matchAll(SPOT)) {
    const [whole, detail = '', words = ''] = match;
    if (detail !== 'not' && !isOneOf(DETAILS, detail)) {
      throw new Error(`${id} line ${line}: "${detail}" is not a detail`);
    }
    text += marked.slice(read, match.index);
    spots.push({ line, from: text.length, text: words, detail });
    text += words;
    read = match.index + whole.length;
  }
  text += marked.slice(read);
  if (/[⟦⟧]/.test(text)) {
    throw new Error(`${id} line ${line}: a mark is left open`);
  }
  return { text, spots };
}

/**
 * The pasted text and the expected answer come from one marked-up file, so
 * the two can't drift apart. README.md lists the marks.
 */
export function readAnnotated(id: string, source: string): Contract {
  const [header = '', ...rest] = source.split('\n---\n');
  const fields = readHeader(id, header);
  const lines: Line[] = [];
  const cuts: Cut[] = [];
  const spots: Spot[] = [];
  let section: { title: string; required: boolean } | undefined;

  for (const row of rest.join('\n---\n').split('\n')) {
    if (!row.trim()) continue;
    const plain = /^@section(\??) (.+)$/.exec(row);
    if (plain) {
      section = { title: plain[2] ?? '', required: plain[1] !== '?' };
      continue;
    }
    const parts = LINE.exec(row);
    if (!parts) throw new Error(`${id}: no mark on "${row}"`);
    const [, mark = '', marked = ''] = parts;
    const line = lines.length + 1;
    const found = readSpots(id, line, marked);
    const removed = readReason(mark);
    const isHeading = mark === '#' || mark === '#?';
    if (isHeading) {
      cuts.push({
        line,
        title: found.text,
        required: mark === '#',
        hasHeading: true,
      });
    } else if (section && !removed) {
      cuts.push({ line, ...section, hasHeading: false });
      section = undefined;
    }
    lines.push({
      text: found.text,
      starts: STARTS[mark] ?? 'yes',
      ...(removed && { removed }),
    });
    spots.push(...found.spots);
  }

  return {
    id,
    kind: fields.get('kind') ?? '',
    hard: fields.get('hard') ?? '',
    isHeldOut: fields.get('held-out') === 'yes',
    missing: readTopics(id, fields.get('missing') ?? ''),
    unsure: readTopics(id, fields.get('unsure') ?? ''),
    lines,
    cuts,
    spots,
  };
}

export function numbered(contract: Contract): string {
  return contract.lines
    .map((line, index) => `${index + 1}| ${line.text}`)
    .join('\n');
}
