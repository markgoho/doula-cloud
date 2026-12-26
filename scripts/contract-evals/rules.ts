import { numbered } from './annotated.ts';
import type { Contract } from './annotated.ts';
import type { Answer } from './answer.ts';
import type { Detail, Topic } from './details.ts';

const BLANK =
  /_{4,}(?:\s*\/\s*_{2,})*|\$_+|\[[^\]]+\]|\{\{[^}]+\}\}|<<[^>]+>>|«[^»]+»/g;
const SIGNATURE = /signature|signed|^date\b|^by:|_{12,}.*date/i;
const PAGE = /^(?:page \d|- ?\d+ ?-|\d+\/\d+$)|©/i;
const HEADING = /^(?:\d+\.?|[A-Z]\.|article \w+\.)?\s*\p{Lu}[^.:]{2,48}$/iu;
const LIST = /^\s*(?:[•▪●*-]|o |\d+(?:\.\d+)?\.? |\([a-z]\))/;

const TOPIC_WORDS: Readonly<Record<Topic, RegExp>> = {
  what_is_included: /visit|support/i,
  paying: /fee|price|cost|pago/i,
  canceling: /cancel|terminat/i,
  on_call: /on call|on-call|available/i,
  backup_doula: /backup|substitut|in my place/i,
  what_a_doula_does_not_do: /medical|médic/i,
  refunds: /refund|return/i,
  photos: /photo|picture|image/i,
  privacy: /priva|confiden/i,
};

function detailFor(before: string, blank: string): Detail {
  const near = `${before.slice(-40)} ${blank}`.toLowerCase();
  if (/due|birth/.test(near)) return 'due_date';
  if (/\$|fee|total|price/.test(near)) return 'price';
  if (near.includes('partner')) return 'partner_name';
  if (/client|name/.test(near)) return 'client_name';
  return 'other';
}

/**
 * The best a page of patterns can do, with no model and no cost. It is here to
 * be beaten: a model that scores no better isn't worth sending a contract to.
 */
export function readByRules(contract: Contract): Answer {
  const text = numbered(contract);
  const remove: Answer['remove'][number][] = [];
  const starts: number[] = [];
  const heads: number[] = [];
  const spots: Answer['spots'][number][] = [];
  let before = '';
  for (const [index, line] of contract.lines.entries()) {
    const at = index + 1;
    if (PAGE.test(line.text) || SIGNATURE.test(line.text)) {
      const why = PAGE.test(line.text) ? 'page' : 'signature';
      remove.push({ first: at, last: at, why });
      continue;
    }
    const isHeading = HEADING.test(line.text) && !/[a-z,]$/.test(before);
    if (isHeading) heads.push(at);
    if (isHeading || LIST.test(line.text) || /[.:!?]$/.test(before)) {
      starts.push(at);
    }
    for (const match of line.text.matchAll(BLANK)) {
      const detail = detailFor(line.text.slice(0, match.index), match[0]);
      spots.push({ line: at, text: match[0], detail, ask: '' });
    }
    before = line.text;
  }
  const cuts = [...new Set([1, ...heads])];
  return {
    starts,
    remove,
    sections: cuts.map((first, index) => ({
      title: contract.lines[first - 1]?.text ?? '',
      first,
      last: (cuts[index + 1] ?? contract.lines.length + 1) - 1,
      heading_lines: heads.includes(first) ? 1 : 0,
    })),
    spots,
    covers: Object.fromEntries(
      Object.entries(TOPIC_WORDS).map(([topic, pattern]) => [
        topic,
        pattern.test(text),
      ])
    ) as Answer['covers'],
  };
}
