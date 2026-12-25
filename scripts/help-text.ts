// All of Help's words as plain text, for a model to read (#4680): one line for
// each line in site/src/lib/help/content/sections/, with an id that says where
// it is stored and the readers it is for.
//
//   ## On call (on-call)
//   on-call.tonight.words.2 [run-a-team] Press **Add a Doula** to pick someone.
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import type {
  HelpSection,
  ReaderKey,
  Words,
} from '../site/src/lib/help/section.ts';
import { SECTIONS, SHARED_PAGES } from '../site/src/lib/help/content/pages.ts';

const SECTION_FILES = path.join(
  import.meta.dir,
  '../site/src/lib/help/content/sections'
);

type Readers = readonly ReaderKey[] | undefined;

// Leaving readers out means everyone who has what the thing is in.
const both = (outer: Readers, inner: Readers): Readers =>
  outer && inner
    ? inner.filter((each) => outer.includes(each))
    : (inner ?? outer);

function wordLines(
  id: string,
  words: Words | undefined,
  outer: Readers
): string[] {
  if (words === undefined) return [];
  const list = typeof words === 'string' || 'text' in words ? [words] : words;
  return list.map((each, index) => {
    const line = typeof each === 'string' ? { text: each } : each;
    const readers = both(outer, line.readers)?.join(', ') ?? 'all';
    return `${id}.${index + 1} [${readers}] ${line.text}`;
  });
}

export function sectionText(name: string, section: HelpSection): string {
  const { page } = section;
  const pictures = (
    id: string,
    list: HelpSection['screens'] = [],
    outer?: Readers
  ) =>
    list.flatMap((each) =>
      wordLines(`${id}.${each.name}`, each.alt, both(outer, each.readers))
    );
  return [
    `## ${name} (${page})`,
    ...wordLines(`${page}.purpose`, section.purpose, undefined),
    ...pictures(`${page}.screen`, section.screens),
    ...section.parts.flatMap((part) => {
      const id = `${page}.${part.key}`;
      return [
        ...wordLines(`${id}.heading`, part.heading, part.readers),
        ...wordLines(`${id}.words`, part.words, part.readers),
        ...wordLines(`${id}.steps`, part.steps, part.readers),
        ...pictures(`${id}.picture`, part.pictures, part.readers),
        ...(part.notes ?? []).flatMap((note, index) => {
          const readers = both(part.readers, note.readers);
          return [
            ...wordLines(
              `${id}.note${index + 1}.question`,
              note.question,
              readers
            ),
            ...wordLines(`${id}.note${index + 1}.answer`, note.answer, readers),
          ];
        }),
      ];
    }),
    ...wordLines(`${page}.notInMenu`, section.notInMenu, undefined),
  ].join('\n');
}

/**
Every section that is written, in the order of the page list.
*/
export async function helpText(): Promise<string> {
  const written: string[] = [];
  for (const { key, name } of [...SECTIONS, ...SHARED_PAGES]) {
    const file = path.join(SECTION_FILES, `${key}.ts`);
    if (!(await Bun.file(file).exists())) continue;
    const section = (await import(file)) as { default: HelpSection };
    written.push(sectionText(name, section.default));
  }
  if (written.length === 0)
    throw new Error(`no Help section in ${SECTION_FILES}`);
  return written.join('\n\n');
}
