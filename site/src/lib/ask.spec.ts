import { describe, expect, it } from 'vitest';
import { piecesOf, replyOf, sameQuestion, savedReply, type AskPageCopy } from '#lib/ask.js';

const lines: AskPageCopy['lines'] = {
	'try-again': 'again', empty: 'empty', 'too-long': 'long', 'limit-hour': 'hour', 'limit-day': 'day', unavailable: 'closed', 'no-script': 'script'
};

const fixed = { kind: 'shown', pages: [], guides: [], isAnswer: false };

describe('replyOf', () => {
	it('shows an answer with its pages, and keeps its id', () => {
		const pages = [{ path: '/pricing', title: 'Pricing' }];
		expect(replyOf(200, { id: 'a', outcome: 'answered', answer: '$20.', pages: [...pages, { path: 1, title: 'No' }, { path: '/x' }, 'no'] }, lines))
			.toEqual({ kind: 'shown', id: 'a', answer: '$20.', pages, guides: [], isAnswer: true, isLast: false });
	});

	it.each<[string, number, unknown, object]>([
		['a fixed line', 200, { id: 'a', outcome: 'turned_away', answer: 'No.' }, { ...fixed, id: 'a', answer: 'No.', isLast: false }],
		['a failure, which has no id', 200, { id: '', outcome: 'failed', answer: 'No.', pages: 'none' }, { ...fixed, answer: 'No.', isLast: false }],
		['the Flag off', 200, { outcome: 'unavailable', answer: 'Closed.' }, { ...fixed, answer: 'Closed.', isLast: true }],
		['ten in an hour', 429, { reason: 'hour', message: 'no' }, { ...fixed, answer: 'hour', isLast: true }],
		['thirty in a day', 429, { reason: 'day' }, { ...fixed, answer: 'day', isLast: true }],
		['the site at its limit', 429, { reason: 'site' }, { ...fixed, answer: 'closed', isLast: true }],
		['too many at once', 200, { outcome: 'busy', answer: 'Later.' }, { kind: 'refused', message: 'again' }],
		['a refused question', 422, { details: { question: 'Too long' } }, { kind: 'refused', message: 'Too long' }],
		['a refusal with no words', 422, { details: {} }, { kind: 'refused', message: 'again' }],
		['a failed server', 500, { message: 'no' }, { kind: 'refused', message: 'again' }],
		['an answer with no words', 200, { outcome: 'answered' }, { kind: 'refused', message: 'again' }],
		['a page in place of an answer', 502, 'Bad gateway', { kind: 'refused', message: 'again' }]
	])('reads %s', (_, status, body, want) => {
		expect(replyOf(status, body, lines)).toEqual(want);
	});
});

it('knows a question to press by its words, and has its answer', () => {
	const cost = { name: 'cost', page: '/ask', question: 'What does it cost?' };
	const pages = [{ path: '/pricing', title: 'Pricing' }];
	const saved = [{ name: 'saved-cost', question: cost.question, answer: '$20.', pages }];
	expect(sameQuestion(' what does it  cost', [cost])).toBe(cost);
	expect(sameQuestion('What does it cost in all?', [cost])).toBeUndefined();
	expect(savedReply(cost, saved)).toEqual({ kind: 'shown', answer: '$20.', pages, guides: [], isAnswer: true, isLast: false });
	expect(savedReply(undefined, saved)).toBeUndefined();
});

it('links the address and a named page, and leaves every other word as text', () => {
	expect(piecesOf('See Bills in Ohio, or <b>hello@doula.cloud</b>', [{ path: '/doula-legislation/ohio', title: 'Bills in Ohio' }])).toEqual([
		{ text: 'See ' },
		{ text: 'Bills in Ohio', href: '/doula-legislation/ohio' },
		{ text: ', or <b>' },
		{ text: 'hello@doula.cloud', href: 'mailto:hello@doula.cloud' },
		{ text: '</b>' }
	]);
});
