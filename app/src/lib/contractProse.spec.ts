import { describe, expect, it } from 'vitest';
import {
	blanksIn,
	breakLine,
	joinLine,
	openingId,
	readTerms,
	sectionFieldId,
	sectionTitleId,
	termsBlocks,
	termsParts,
	termsProblems,
	tidyPasted,
	toggleBullets,
	writeTerms
} from './contractProse.js';

// The same terms and the same answer as TestTermsBlocks_ReadsTheLayout
// (api/internal/contracts/terms_layout_internal_test.go).
describe('termsBlocks', () => {
	it('reads titles, paragraphs and bullets a line at a time', () => {
		expect(termsBlocks('Opening line.\r\n\r\n##  Paying \nHalf now.\nHalf later.\n\n• First\n- Second\n##Not a title\n-5 degrees')).toEqual([
			{ kind: 'paragraph', text: 'Opening line.' },
			{ kind: 'heading', text: 'Paying' },
			{ kind: 'paragraph', text: 'Half now.' },
			{ kind: 'paragraph', text: 'Half later.' },
			{ kind: 'bullet', text: 'First' },
			{ kind: 'bullet', text: 'Second' },
			{ kind: 'paragraph', text: '##Not a title' },
			{ kind: 'paragraph', text: '-5 degrees' }
		]);
	});
});

describe('readTerms and writeTerms', () => {
	const prose = 'Between us.\n\nAnd you.\n\n## Included\n\nTwo things:\n\n• A visit\n• A birth\n\n## Price\n\n{{price}}';

	it('keeps an opening and its sections as they were', () => {
		const terms = readTerms(prose);

		expect(terms).toEqual({
			opening: 'Between us.\n\nAnd you.',
			sections: [
				{ id: 1, title: 'Included', text: 'Two things:\n\n• A visit\n• A birth' },
				{ id: 2, title: 'Price', text: '{{price}}' }
			]
		});
		expect(writeTerms(terms)).toBe(prose);
	});

	it('reads prose with no titles as an opening alone', () => {
		expect(readTerms('One line.\nAnother.')).toEqual({ opening: 'One line.\n\nAnother.', sections: [] });
	});

	it('writes a section with no words as its title', () => {
		expect(writeTerms({ opening: '', sections: [{ title: ' Photos ', text: '' }] })).toBe('## Photos');
	});
});

describe('termsParts', () => {
	it('tells the words from the details in them, whoever made up the detail', () => {
		expect(termsParts('For {{client_name}} at {{ plan_url }}')).toEqual([
			{ text: 'For ' },
			{ token: '{{client_name}}', label: 'Client name' },
			{ text: ' at ' },
			{ token: '{{ plan_url }}', label: 'plan url' }
		]);
	});
});

describe('blanksIn', () => {
	it('finds brackets and lines to write on, and not a detail’s own underscores', () => {
		expect(blanksIn('{{engagement_start_date}} [days] or ____')).toEqual([
			{ start: 26, text: '[days]' },
			{ start: 36, text: '____' }
		]);
	});
});

describe('termsProblems', () => {
	it('finds nothing in finished terms', () => {
		expect(termsProblems(readTerms('Hello.\n## Price\n{{price}}'))).toEqual([]);
	});

	it('asks for terms where there are none', () => {
		expect(termsProblems({ opening: ' ', sections: [] })).toEqual([{ message: 'Write your terms' }]);
	});

	it('names every blank and every section with no name, where it is', () => {
		expect(
			termsProblems({
				opening: 'Between [name] and you',
				sections: [
					{ id: 1, title: 'Canceling', text: '[days] days' },
					{ id: 2, title: ' ', text: '____' }
				]
			})
		).toEqual([
			{ message: 'Fill in [name]', targetId: openingId },
			{ message: 'Fill in [days] under Canceling', targetId: sectionFieldId(1), sectionId: 1 },
			{ message: 'Name this section', targetId: sectionTitleId(2), sectionId: 2 },
			{ message: 'Fill in ____ under the unnamed section', targetId: sectionFieldId(2), sectionId: 2 }
		]);
	});
});

// `|` is the caret; two of them are a selection.
function at(marked: string): [string, number, number] {
	const start = marked.indexOf('|');
	const end = marked.lastIndexOf('|');
	return [marked.replaceAll('|', ''), start, start === end ? end : end - 1];
}
const shown = ({ value, caret }: { value: string; caret: number }) => `${value.slice(0, caret)}|${value.slice(caret)}`;

describe('breakLine', () => {
	it.each([
		['a new paragraph', 'One|two', 'One\n\n|two'],
		['one break between paragraphs, not two', 'One|\n\nTwo', 'One\n\n|Two'],
		['nothing on an empty line', 'One\n\n|', 'One\n\n|'],
		['the next bullet', '• One|', '• One\n• |'],
		['the end of a list', '• One\n• |', '• One\n|'],
		['over a selection', 'One |two| three', 'One \n\n| three']
	])('starts %s', (_what, before, after) => {
		const edit = breakLine(...at(before));
		expect(shown(edit)).toBe(after);
	});
});

describe('joinLine', () => {
	it.each([
		['the space between two paragraphs', 'One\n\n|Two', 'One|Two'],
		['a bullet', '• One\n• |Two', '• One\n|Two']
	])('takes out %s', (_what, before, after) => {
		const [value, caret] = at(before);
		expect(shown(joinLine(value, caret)!)).toBe(after);
	});

	it('leaves one character to the browser', () => {
		expect(joinLine('One', 3)).toBeUndefined();
	});
});

describe('toggleBullets', () => {
	it.each([
		['one line', 'One|', '• One|'],
		['an empty line', '|', '• |'],
		['the lines selected, and no blank one between', 'A\n\nO|ne\n\nTw|o\n\nB', 'A\n\n• One\n• Two|\n\nB'],
		['a list with a paragraph in it', '|• One\nTwo|', '• One\n• Two|'],
		['back to paragraphs', '|• One\n• Two|', 'One\n\nTwo|']
	])('turns %s', (_what, before, after) => {
		const edit = toggleBullets(...at(before));
		expect(shown(edit)).toBe(after);
	});
});

describe('tidyPasted', () => {
	it('makes any bullet ours and leaves a dash inside a line', () => {
		expect(tidyPasted('We will:\r\n  ● Visit\r\n*\tCall - daily')).toBe('We will:\n• Visit\n• Call - daily');
	});
});
