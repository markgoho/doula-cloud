import { describe, expect, it } from 'vitest';
import { lineFor, linesFor, plainText, runsOf } from './words.js';

describe('runsOf', () => {
	it('tells a label and a link from the words around them', () => {
		expect(runsOf('Press **Add a Client**, or read [Staff](staff#roles).')).toEqual([
			{ text: 'Press ' },
			{ text: 'Add a Client', isLabel: true },
			{ text: ', or read ' },
			{ text: 'Staff', to: 'staff#roles' },
			{ text: '.' }
		]);
	});

	it('leaves nothing over around a line that is one label', () => {
		expect(runsOf('**Save**')).toEqual([{ text: 'Save', isLabel: true }]);
		expect(plainText('No **Save** button?')).toBe('No Save button?');
	});
});

describe('linesFor', () => {
	const words = ['For all.', { readers: ['contractor' as const], text: 'For one.' }];

	it('gives a reader the shared lines and that reader’s own, in order', () => {
		expect(linesFor(words, 'contractor').map(({ text }) => text)).toEqual(['For all.', 'For one.']);
		expect(linesFor(words, 'run-a-team').map(({ text }) => text)).toEqual(['For all.']);
	});

	it('gives a page with no reader the lines that name none', () => {
		expect(linesFor(words, undefined).map(({ text }) => text)).toEqual(['For all.']);
		expect(linesFor({ text: 'Alone.' }, undefined)).toEqual([{ text: 'Alone.' }]);
	});

	it('is empty where there are no words', () => {
		expect(linesFor(undefined, 'contractor')).toEqual([]);
		expect(lineFor(undefined, 'contractor')).toBe('');
	});
});
