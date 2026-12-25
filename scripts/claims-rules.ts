#!/usr/bin/env bun
// `bun scripts/claims-rules.ts`: writes the generated parts of
// docs/research/claims-rules-provenance.md from
// api/internal/payerrates/rules.json, the inventory of claims rules (#3703).
import { parseJson } from './parseJson.ts';

const ROOT = `${import.meta.dir}/..`;
export const RULES_FILE = `${ROOT}/api/internal/payerrates/rules.json`;
export const DOC_FILE = `${ROOT}/docs/research/claims-rules-provenance.md`;

export type Rule = {
  id: string;
  group: string;
  rule: string;
  where?: string[];
  facts?: string[];
  keptBy?: string;
  source?: string;
  quote?: string;
  tag: string;
  scope: string;
  stays?: string;
  note?: string;
  allowed?: { because: string; until: string };
};
export type Source = {
  key: string;
  by: string;
  title: string;
  url: string;
  detail?: string;
};
export type Exception = {
  url: string;
  how: 'manual' | 'workflow' | 'fetch';
  because: string;
  recheckBy?: string;
  by?: string;
  fetchUrl?: string;
  keep?: string;
  from?: string;
  to?: string;
};
export type Index = {
  url: string;
  title: string;
  links: string;
  read: { url: string; because: string }[];
};
type Answer = {
  key: string;
  from: string;
  by: string;
  answered: string;
  question: string;
  text: string;
  kept: string;
  recordedIn: string;
};
type Office = {
  id: string;
  name: string;
  at: string;
  printedIn: string;
  sent?: string;
};
type Question = {
  key: string;
  office: string;
  rules: string[];
  ask?: string;
  closed?: {
    how: 'replied' | 'answered' | 'dropped' | 'deferred';
    because: string;
  };
};
export type Inventory = {
  groups: { id: string; table: string; counted: string }[];
  rules: Rule[];
  choices: { choice: string; where: string[]; recordedIn: string }[];
  sources: Source[];
  answers: Answer[];
  offices: Office[];
  questions: Question[];
  watch: Exception[];
  indexes: Index[];
};

export async function readInventory(): Promise<Inventory> {
  return parseJson<Inventory>(await Bun.file(RULES_FILE).text());
}

const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => '---'), ...rows]
    .map((cells, at) =>
      at === 1 ? `|${cells.join('|')}|` : `| ${cells.join(' | ')} |`
    )
    .join('\n');

const whereOf = ({ facts = [], where = [] }: Rule) =>
  [...(facts.length > 0 ? ['rates.json'] : []), ...where].join(', ');

function ruleTable(group: string, rules: Rule[]): string {
  if (group === 'reasons') {
    return table(
      ['#', 'Code', "X12's words", 'Tag', 'Note'],
      rules.map((r) => [r.id, r.rule, r.quote ?? 'none', r.tag, r.note ?? ''])
    );
  }
  if (group.startsWith('states')) {
    return table(
      ['#', 'Rule', 'Where', 'Quote', 'Tag', 'Note'],
      rules.map((r) => [
        r.id,
        r.rule,
        whereOf(r),
        r.quote ?? 'none',
        r.tag,
        r.note ?? '',
      ])
    );
  }
  return table(
    ['#', 'Rule', 'Where', 'Source', 'Quote', 'Tag', 'Scope', 'Note'],
    rules.map((r) => [
      r.id,
      r.rule,
      whereOf(r),
      r.source ?? 'none',
      r.quote ?? 'none',
      r.tag,
      r.scope,
      [r.stays, r.note].filter(Boolean).join('. '),
    ])
  );
}

function countTable(
  { groups, rules }: Inventory,
  columns: [string, (rule: Rule) => boolean][]
): string {
  const rowOf = (name: string, of: Rule[]) => [
    name,
    ...columns.map(([, isCounted]) =>
      String(of.filter((rule) => isCounted(rule)).length)
    ),
  ];
  const names = [...new Set(groups.map(({ counted }) => counted))];
  return table(
    ['Table', ...columns.map(([name]) => name)],
    [
      ...names.map((name) => {
        const ids = new Set(
          groups.filter(({ counted }) => counted === name).map(({ id }) => id)
        );
        return rowOf(
          name,
          rules.filter(({ group }) => ids.has(group))
        );
      }),
      rowOf('**All**', rules).map((cell, at) =>
        at === 0 ? cell : `**${cell}**`
      ),
    ]
  );
}

const questionLine = ({ key, rules, ask, closed }: Question) =>
  `- **${key}** (${rules.join(', ')}): ${[
    ...(ask === undefined ? [] : [`"${ask}"`]),
    ...(closed === undefined ? [] : [closed.because]),
  ].join(' ')}`;

/**
The open questions under the office each goes to, then the closed ones by how
they closed.
*/
function questionList({ offices, questions }: Inventory): string {
  const open = offices.flatMap(({ id, name, at, printedIn, sent }) => {
    const asked = questions.filter(
      ({ office, closed }) => office === id && closed === undefined
    );
    return asked.length === 0
      ? []
      : [
          `### ${name}`,
          `${at}, printed in ${printedIn}. ${sent === undefined ? 'Not sent yet.' : `Sent on ${sent}, by email.`}`,
          asked.map((one) => questionLine(one)).join('\n'),
        ];
  });
  const closed = (
    [
      ['replied', 'Answered in writing'],
      ['answered', 'Answered by published sources'],
      ['dropped', 'Not asked'],
      ['deferred', 'Deferred, and what brings each back'],
    ] as const
  ).flatMap(([how, heading]) => [
    `### ${heading}`,
    questions
      .filter((one) => one.closed?.how === how)
      .map((one) => questionLine(one))
      .join('\n'),
  ]);
  return [...open, ...closed].join('\n\n');
}

const tagged = (tag: string) => (rule: Rule) => rule.tag === tag;
const scoped = (scope: string) => (rule: Rule) => rule.scope === scope;

/**
Each generated part of the document, by the name in its marker.
*/
export function parts(inventory: Inventory): Record<string, string> {
  const { groups, rules, choices, sources, answers, watch, indexes } =
    inventory;
  const own = rules.filter(({ group }) => group !== 'reasons');
  return {
    counts: `${countTable(inventory, [
      ['Rules', () => true],
      ['quoted', tagged('quoted')],
      ['answered', tagged('answered')],
      ['inferred', tagged('inferred')],
      ['inferred, not read', tagged('inferred, not read')],
      ['Wrong', ({ note = '' }) => note.startsWith('**Wrong**')],
    ])}\n\n"Wrong" is a part of "inferred". The ${rules.length - own.length} reason codes are translations of X12's list, so read the quoted total with them set aside: ${own.filter(tagged('quoted')).length} of ${own.length}.`,
    scopes: countTable(inventory, [
      ['generic', scoped('generic')],
      ['data', scoped('data')],
      ['hardcoded', scoped('hardcoded')],
    ]),
    ...Object.fromEntries(
      groups.map(({ id }) => [
        id,
        ruleTable(
          id,
          rules.filter(({ group }) => group === id)
        ),
      ])
    ),
    allowed: table(
      ['#', 'Rule', 'Why it may stand', 'Until'],
      rules.flatMap(({ id, rule, allowed }) =>
        allowed === undefined
          ? []
          : [[id, rule, allowed.because, allowed.until]]
      )
    ),
    choices: table(
      ['Choice', 'Where', 'Recorded in'],
      choices.map((c) => [c.choice, c.where.join(', '), c.recordedIn])
    ),
    answers: answers
      .map((a) =>
        [
          `### ${a.key}`,
          `- **From:** ${a.from}, by ${a.by}, ${a.answered}`,
          `- **Asked:** ${a.question}`,
          `- **Answer:** "${a.text}"`,
          `- **What is kept:** ${a.kept}`,
          `- **Recorded in:** ${a.recordedIn}`,
        ].join('\n')
      )
      .join('\n\n'),
    questions: questionList(inventory),
    'by-hand': table(
      ['Source', 'Why a job cannot read it', 'Read again by'],
      watch
        .filter(({ how }) => how === 'manual')
        .map((w) => [`<${w.url}>`, w.because, w.recheckBy ?? ''])
    ),
    indexes: indexes.map(({ title, url }) => `- [${title}](${url})`).join('\n'),
    sources: sources
      .map(
        ({ key, by, title, url, detail }) =>
          `- **${key}**: ${by}, [${title}](${url})${detail === undefined ? '' : `, ${detail}`}`
      )
      .join('\n'),
    links: [
      ...sources.map(({ key, url }) => `[${key}]: ${url}`),
      ...answers.map(({ key }) => `[${key}]: #${key.toLowerCase()}`),
    ].join('\n'),
  };
}

const startOf = (name: string) => `<!-- from rules.json: ${name} -->`;
const END = '<!-- end -->';

export function render(document: string, inventory: Inventory): string {
  let text = document;
  const written = Object.entries(parts(inventory));
  for (const [name, part] of written) {
    const from = text.indexOf(startOf(name));
    const to = text.indexOf(END, from);
    if (from === -1 || to === -1) {
      throw new Error(`The document has no "${startOf(name)}" part.`);
    }
    text = `${text.slice(0, from)}${startOf(name)}\n\n${part}\n\n${text.slice(to)}`;
  }
  return text;
}

if (import.meta.main) {
  const document = await Bun.file(DOC_FILE).text();
  await Bun.write(DOC_FILE, render(document, await readInventory()));
}
