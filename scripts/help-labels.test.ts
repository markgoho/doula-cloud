import { describe, expect, test } from 'bun:test';
import type { HelpSection } from '../site/src/lib/help/section.ts';
import { appTexts, labelProblems, textsIn } from './help-labels.ts';
import { helpSections, type NamedSection } from './help-sections.ts';

const texts = new Set(['Add a Doula', "Doula's day", 'Save']);

function quoting(
  words: HelpSection['purpose'],
  rest: Partial<HelpSection> = {}
): NamedSection {
  return {
    name: 'On call',
    section: {
      page: 'on-call',
      purpose: 'See it.',
      parts: [{ key: 'one', heading: 'One', words }],
      ...rest,
    },
  };
}

describe('labelProblems', () => {
  test('passes a label the app has, whole, with either apostrophe', () => {
    const section = quoting('Press **Add a Doula**, then **Doula’s day**.');
    expect(labelProblems([section], texts)).toEqual([]);
  });

  test('fails one it lacks, or has only part of, with the section, the reader and the line', () => {
    const section = quoting([
      { readers: ['contractor'], text: 'Press **Add**.' },
      'Press **Save**.',
      'Press **Gone**.',
    ]);
    expect(labelProblems([section], texts)).toEqual([
      'on-call, contractor, quotes "Add", and the app has no such label. In: "Press **Add**."',
      'on-call, every reader, quotes "Gone", and the app has no such label. In: "Press **Gone**."',
    ]);
  });

  test('passes one the app puts together, with the reason and not without', () => {
    const text = 'Press **Add Maya**.';
    const built = (reason: string) =>
      quoting({ text, builtLabels: { 'Add Maya': reason } });
    expect(
      labelProblems([built("AddButton puts the Doula's name after Add")], texts)
    ).toEqual([]);
    expect(labelProblems([built(' ')], texts)).toHaveLength(1);
  });

  test('reads every place a label can stand', () => {
    const line = 'No **Gone**?';
    const section = quoting(line, {
      purpose: line,
      notInMenu: line,
      screens: [{ name: 'x', alt: line }],
      parts: [
        {
          key: 'one',
          readers: ['on-a-team', 'contractor'],
          heading: line,
          words: line,
          steps: line,
          pictures: [{ name: 'x', alt: line }],
          notes: [{ readers: ['contractor'], question: line, answer: line }],
        },
      ],
    });
    const found = labelProblems([section], texts);
    expect(found).toHaveLength(9);
    expect(
      found.filter((each) => each.startsWith('on-call, contractor,'))
    ).toHaveLength(2);
    expect(
      found.filter((each) =>
        each.startsWith('on-call, on-a-team and contractor,')
      )
    ).toHaveLength(4);
  });
});

describe('textsIn', () => {
  test('reads the text, the attributes and the strings of a component, and no comment or style', () => {
    const source = [
      '<script>',
      "  const title = 'Time away'; // 'Not this'",
      "  // const old = 'Old label';",
      '</script>',
      '<!-- <p>Was here</p> -->',
      '<button onclick={() => save()}>',
      '  Save &amp;',
      '  close',
      '</button>',
      '<Button label="Add a Doula" hint={isOpen ? \'Open\' : `Shut`} />',
      '<style>',
      ".x { content: 'Styled'; }",
      '</style>',
    ].join('\n');
    const found = textsIn('a.svelte', source);
    for (const text of [
      'Time away',
      'Save & close',
      'Add a Doula',
      'Open',
      'Shut',
    ])
      expect(found).toContain(text);
    for (const text of ['Old label', 'Was here', 'Styled'])
      expect(found).not.toContain(text);
  });

  test('reads the strings of a module', () => {
    expect(textsIn('a.ts', "export const A = 'Any Doula';")).toEqual([
      'Any Doula',
    ]);
  });
});

test('the app and Help are there to read', async () => {
  const [app, sections] = await Promise.all([appTexts(), helpSections()]);
  expect(app.size).toBeGreaterThan(1000);
  expect(sections.map(({ section }) => section.page)).toContain('on-call');
});
