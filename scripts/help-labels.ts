#!/usr/bin/env bun
// `bun scripts/help-labels.ts`: exits 1 when Help quotes a button or label
// that the app's own text doesn't have (#4665). The daily run calls it. CI
// runs it only on a pull request that changes Help, so a button can be
// renamed without touching Help (ADR-0087).
//
// A label the app puts together from parts is never whole in its text. Its
// line says how the app makes it, in `builtLabels`.
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import {
  NOT_COPY,
  QUOTED,
  quotedStringsInSource,
  regionLines,
} from '../app/src/lib/quotedCopy.ts';
import type { HelpSection, Line } from '../site/src/lib/help/section.ts';
import { allLines, runsOf } from '../site/src/lib/help/words.ts';

const ROOT = path.join(import.meta.dir, '..');

function normal(text: string): string {
  return text
    .replaceAll('&amp;', '&')
    .replaceAll('’', "'")
    .replaceAll(/\s+/g, ' ')
    .trim();
}

const quotedIn = (text: string) =>
  text
    .matchAll(QUOTED)
    .map((match) => String(match.at(1) ?? match.at(2) ?? match.at(3)))
    .toArray();

/**
Every whole piece of text in one file of the app: its quoted strings and,
in a component, the text between its tags and expressions.
*/
export function textsIn(file: string, source: string): string[] {
  if (file.endsWith('.ts'))
    return quotedStringsInSource(source).map(({ text }) => normal(text));
  const lines = regionLines(source);
  const script = lines.filter(({ region }) => region === 'script');
  const markup = lines
    .filter(({ region }) => region === 'markup')
    .map(({ text }) => text)
    .join('\n');
  return [
    ...script.flatMap(({ text }) => quotedIn(text)),
    ...quotedIn(markup),
    ...markup.split(/[<>{}]/),
  ].map((text) => normal(text));
}

type Placed = { line: Line; readers: readonly string[] | undefined };

function linesOf(section: HelpSection): Placed[] {
  const whole = [
    section.purpose,
    section.notInMenu,
    ...(section.screens ?? []).map(({ alt }) => alt),
  ]
    .flatMap((words) => allLines(words))
    .map((line) => ({ line, readers: line.readers }));
  const inParts = section.parts.flatMap((part) =>
    [
      part.heading,
      part.words,
      part.steps,
      ...(part.pictures ?? []).map(({ alt }) => alt),
      ...(part.notes ?? []).flatMap(({ question, answer, readers }) =>
        [...allLines(question), ...allLines(answer)].map((line) => ({
          ...line,
          readers: line.readers ?? readers,
        }))
      ),
    ]
      .flatMap((words) => allLines(words))
      .map((line) => ({ line, readers: line.readers ?? part.readers }))
  );
  return [...whole, ...inParts];
}

/**
The labels Help quotes that are not in `texts`, one line for each, with the
section, its readers and the line.
*/
export function labelProblems(
  sections: readonly HelpSection[],
  texts: ReadonlySet<string>
): string[] {
  return sections.flatMap((section) =>
    linesOf(section).flatMap(({ line, readers = ['every reader'] }) =>
      runsOf(line.text)
        .filter(({ isLabel, text }) => isLabel && !texts.has(normal(text)))
        .filter(({ text }) => !line.builtLabels?.[text]?.trim())
        .map(
          ({ text }) =>
            `${section.page}, ${readers.join(' and ')}, quotes "${text}", and the app has no such label. In: "${line.text}"`
        )
    )
  );
}

export async function appTexts(root = ROOT): Promise<Set<string>> {
  // Not one path from the root: ci-affected.ts would read it as the site job's
  // read of the whole app, and run that job for every change to the app.
  const source = path.join(root, 'app', 'src');
  const files = [
    ...new Bun.Glob('{lib,routes}/**/*.{svelte,ts}').scanSync(source),
  ].filter(
    (file) =>
      !NOT_COPY.test(file) &&
      !file.endsWith('.d.ts') &&
      !file.startsWith('routes/style-guide/')
  );
  const texts = await Promise.all(
    files.map(async (file) =>
      textsIn(file, await Bun.file(path.join(source, file)).text())
    )
  );
  return new Set(texts.flat());
}

export async function helpSections(root = ROOT): Promise<HelpSection[]> {
  const folder = path.join(root, 'site/src/lib/help/content/sections');
  const files = [...new Bun.Glob('*.ts').scanSync(folder)].toSorted((a, b) =>
    a.localeCompare(b)
  );
  const modules = await Promise.all(
    files.map(
      (file) =>
        import(path.join(folder, file)) as Promise<{ default: HelpSection }>
    )
  );
  return modules.map((module) => module.default);
}

if (import.meta.main) {
  const problems = labelProblems(await helpSections(), await appTexts());
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exitCode = 1;
  else console.log("Every label Help quotes is in the app's text.");
}
