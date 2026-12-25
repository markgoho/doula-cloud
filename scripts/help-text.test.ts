// Help as the first read sees it (#4680).
import { expect, test } from 'bun:test';
import { FIRST_CLIENT_NOTE } from '../site/src/lib/help/content/pages.ts';
import { helpText, sectionText } from './help-text.ts';

test('gives every line an id for where it is stored, and its readers', () => {
  const text = sectionText({
    name: 'On call',
    footNote: 'It shows up later.',
    section: {
      page: 'on-call',
      purpose: 'See who is on call.',
      screens: [{ name: 'team', readers: ['run-a-team'], alt: 'Two cards.' }],
      parts: [
        {
          key: 'tonight',
          group: 'Now',
          readers: ['run-a-team', 'contractor'],
          heading: 'Tonight',
          words: [
            'Each card is a birth.',
            { readers: ['run-a-team', 'on-a-team'], text: 'Press **Add**.' },
          ],
          steps: { text: 'Choose a Doula.' },
          pictures: [{ name: 'card', alt: 'One card.' }],
          notes: [
            {
              readers: ['contractor'],
              question: 'No **Add** button?',
              answer: 'Ask an Owner.',
            },
          ],
        },
        { key: 'after', group: 'Now', heading: 'After' },
        { key: 'later', group: 'Next', heading: 'Later' },
      ],
      notInMenu: 'You have none.',
    },
  });
  expect(text.split('\n')).toEqual([
    '## On call (on-call)',
    'on-call.purpose.1 [all] See who is on call.',
    'on-call.screen.team.1 [run-a-team] Two cards.',
    'on-call.tonight.group.1 [all] Now',
    'on-call.tonight.heading.1 [run-a-team, contractor] Tonight',
    'on-call.tonight.words.1 [run-a-team, contractor] Each card is a birth.',
    'on-call.tonight.words.2 [run-a-team] Press **Add**.',
    'on-call.tonight.steps.1 [run-a-team, contractor] Choose a Doula.',
    'on-call.tonight.picture.card.1 [run-a-team, contractor] One card.',
    'on-call.tonight.note1.question.1 [contractor] No **Add** button?',
    'on-call.tonight.note1.answer.1 [contractor] Ask an Owner.',
    'on-call.after.heading.1 [all] After',
    'on-call.later.group.1 [all] Next',
    'on-call.later.heading.1 [all] Later',
    'on-call.notInMenu.1 [all] You have none.',
    'on-call.footNote.1 [all] It shows up later.',
  ]);
});

test('has the note a section gets from outside its own file', async () => {
  expect(await helpText()).toContain(
    `on-call.footNote.1 [all] ${FIRST_CLIENT_NOTE}`
  );
});

test("reads Help's own sections, each line with an id of its own", async () => {
  const text = await helpText();
  const lines = text
    .split('\n')
    .filter((line) => line !== '' && !line.startsWith('## '));
  expect(lines.length).toBeGreaterThan(0);
  const ids = lines.map((line) => line.split(' ', 1)[0]);
  expect(new Set(ids).size).toBe(ids.length);
});
