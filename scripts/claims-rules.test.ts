import { describe, expect, test } from 'bun:test';
import { DOC_FILE, readInventory, render } from './claims-rules.ts';

describe('the claims rules document', () => {
  test('says what rules.json says', async () => {
    const document = await Bun.file(DOC_FILE).text();
    expect(
      render(document, await readInventory()) === document
        ? 'the same'
        : 'different: run `bun scripts/claims-rules.ts`'
    ).toBe('the same');
  });

  test('shows a changed rule', async () => {
    const inventory = await readInventory();
    const document = await Bun.file(DOC_FILE).text();
    const [first] = inventory.rules;
    if (first === undefined) throw new Error('no rules');
    first.rule = 'A rule nobody wrote down';
    expect(render(document, inventory)).toContain('A rule nobody wrote down');
  });

  test('moves a question that closed out from under its office', async () => {
    const inventory = await readInventory();
    const document = await Bun.file(DOC_FILE).text();
    const [first] = inventory.questions;
    if (first === undefined) throw new Error('no questions');
    first.closed = { how: 'answered', because: 'The office wrote back.' };
    const text = render(document, inventory);
    expect(text.indexOf(`**${first.key}** (`)).toBeGreaterThan(
      text.indexOf('### Answered by published sources')
    );
    expect(text).toContain(`"${first.ask}" The office wrote back.`);
  });

  test('refuses a document with a part missing', async () => {
    const inventory = await readInventory();
    expect(() => render('# Nothing here', inventory)).toThrow(
      'The document has no "<!-- from rules.json: counts -->" part.'
    );
  });
});
