import { describe, expect, it } from 'vitest';
import { parseAskCopy } from '#lib/askCopy.js';

const COPY = `# Words

## The page

| Name | Line |
|---|---|
| \`title\` | Ask a question |
| \`count-one\` | 1 character left |

## Fixed lines

| Name | When | Line |
|---|---|---|
| \`care\` | It is about care | Ask a midwife. |

Text between.

## Questions to press

| Name | Page | Question |
|---|---|---|
| \`twins\` | /pricing | Do twins cost more? |

## Saved answers

| Name | Question | Pages | Answer |
|---|---|---|---|
| \`saved-twins\` | Do twins cost more? | [Costs](/pricing), [Home](/) | No. |
`;

describe('parseAskCopy', () => {
	it('reads the four tables by name', () => {
		expect(parseAskCopy(COPY)).toEqual({
			page: { title: 'Ask a question', 'count-one': '1 character left' },
			lines: { care: 'Ask a midwife.' },
			questions: [{ name: 'twins', page: '/pricing', question: 'Do twins cost more?' }],
			saved: [{ name: 'saved-twins', question: 'Do twins cost more?', answer: 'No.', pages: [{ path: '/pricing', title: 'Costs' }, { path: '/', title: 'Home' }] }]
		});
	});

	it.each([
		['a table that is gone', COPY.replace('## Fixed lines', '## Lines'), 'no rows under "Fixed lines"'],
		['a row with a cell missing', COPY.replace('| It is about care ', ''), '"care" is not a whole row'],
		['an empty cell', COPY.replace('Ask a midwife.', ' '), '"care" is not a whole row'],
		['one name for two things', COPY.replace('`twins`', '`care`'), 'uses the name "care" twice']
	])('refuses %s', (_, copy, message) => {
		expect(() => parseAskCopy(copy)).toThrow(message);
	});
});
