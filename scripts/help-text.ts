// All of Help's words as plain text, for a model to read (#4680): one line for
// each line in Help, with an id that says where it is stored and the readers
// it is for.
//
//   ## On call (on-call)
//   on-call.tonight.words.2 [run-a-team] Press **Add a Doula** to pick someone.
import { helpSections, linesOf, type NamedSection } from './help-sections.ts';

export function sectionText(named: NamedSection): string {
  return [
    `## ${named.name} (${named.section.page})`,
    ...linesOf(named).map(
      ({ id, readers, line }) =>
        `${id} [${readers?.join(', ') ?? 'all'}] ${line.text}`
    ),
  ].join('\n');
}

export async function helpText(): Promise<string> {
  const sections = await helpSections();
  return sections.map((each) => sectionText(each)).join('\n\n');
}
