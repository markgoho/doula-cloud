// Help's own sections and every line in them, for the scripts that read all of
// Help: its words as text (help-text.ts) and the labels it quotes
// (help-labels.ts).
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import {
  FIRST_CLIENT_NOTE,
  SECTIONS,
  SHARED_PAGES,
} from '../site/src/lib/help/content/pages.ts';
import type {
  HelpSection,
  Line,
  ReaderKey,
  Words,
} from '../site/src/lib/help/section.ts';
import { allLines } from '../site/src/lib/help/words.ts';

const SECTION_FILES = path.join(
  import.meta.dir,
  '../site/src/lib/help/content/sections'
);

export type NamedSection = {
  name: string;
  section: HelpSection;
  // What the page adds at the section's foot, from outside its file.
  footNote?: string;
};

type Readers = readonly ReaderKey[] | undefined;
export type PlacedLine = {
  // Where the line is stored: "on-call.tonight.words.2".
  id: string;
  // Who gets it, or undefined for everyone.
  readers: Readers;
  line: Line;
};

// Leaving readers out means everyone who has what the thing is in.
const both = (outer: Readers, inner: Readers): Readers =>
  outer && inner
    ? inner.filter((each) => outer.includes(each))
    : (inner ?? outer);

function placed(id: string, words: Words | undefined, outer?: Readers) {
  return allLines(words).map((line, index): PlacedLine => ({
    id: `${id}.${index + 1}`,
    readers: both(outer, line.readers),
    line,
  }));
}

/**
Every line of a section, in the order a page has them.
*/
export function linesOf({ section, footNote }: NamedSection): PlacedLine[] {
  const { page } = section;
  const pictures = (
    id: string,
    list: HelpSection['screens'] = [],
    outer?: Readers
  ) =>
    list.flatMap((each) =>
      placed(`${id}.${each.name}`, each.alt, both(outer, each.readers))
    );
  return [
    ...placed(`${page}.purpose`, section.purpose),
    ...pictures(`${page}.screen`, section.screens),
    ...section.parts.flatMap((part, index) => {
      const id = `${page}.${part.key}`;
      const isGroupsFirst = part.group !== section.parts[index - 1]?.group;
      return [
        ...placed(`${id}.group`, isGroupsFirst ? part.group : undefined),
        ...placed(`${id}.heading`, part.heading, part.readers),
        ...placed(`${id}.words`, part.words, part.readers),
        ...placed(`${id}.steps`, part.steps, part.readers),
        ...pictures(`${id}.picture`, part.pictures, part.readers),
        ...(part.notes ?? []).flatMap((note, noteIndex) => {
          const noteId = `${id}.note${noteIndex + 1}`;
          const readers = both(part.readers, note.readers);
          return [
            ...placed(`${noteId}.question`, note.question, readers),
            ...placed(`${noteId}.answer`, note.answer, readers),
          ];
        }),
      ];
    }),
    ...placed(`${page}.notInMenu`, section.notInMenu),
    ...placed(`${page}.footNote`, footNote),
  ];
}

/**
Every section that is written, in the order of the page list.
*/
export async function helpSections(): Promise<NamedSection[]> {
  const written: NamedSection[] = [];
  for (const page of [...SECTIONS, ...SHARED_PAGES]) {
    const file = path.join(SECTION_FILES, `${page.key}.ts`);
    if (!(await Bun.file(file).exists())) continue;
    const { default: section } = (await import(file)) as {
      default: HelpSection;
    };
    written.push({
      name: page.name,
      section,
      ...('startsWithFirstClient' in page && { footNote: FIRST_CLIENT_NOTE }),
    });
  }
  if (written.length === 0)
    throw new Error(`no Help section in ${SECTION_FILES}`);
  return written;
}
