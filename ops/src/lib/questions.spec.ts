import { describe, expect, it, vi } from 'vitest';
import {
	FILTERS,
	filtersOf,
	kindLabel,
	listHref,
	markFacts,
	outcomeLabel,
	pageLink,
	questionFacts,
	readQuestion,
	searchQuestions,
	sendMark,
	sendQuestionDeletion,
	spentLine,
	withFilter,
	withMarks,
	type QuestionLine,
	type QuestionSummary,
	type QuestionView
} from './questions.ts';

function answering(status: number, body: unknown) {
	return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

const askedAt = '2026-12-20T15:30:00Z';

const question: QuestionView = {
	id: 'q-1',
	question: 'What does it cost?',
	askedAt,
	kind: 'product',
	outcome: 'answered',
	answer: '$25 a birth.',
	pages: ['/pricing', 'facts'],
	sourceVersion: 'abc123',
	sorted: { model: 'google/gemini-decision-2', costNanoUsd: 120_000 },
	answered: { model: 'deepseek/deepseek-v4.1-flash-1214', host: 'Fireworks', costNanoUsd: 2_500_000 },
	marks: [],
	run: []
};

function line(outcome: QuestionLine['outcome'], kind?: QuestionLine['kind']): QuestionLine {
	return { id: 'q', question: 'Why?', askedAt, outcome, kind };
}

function sent(fetcher: ReturnType<typeof answering>) {
	const [path, init] = fetcher.mock.calls[0]!;
	return { path, method: init?.method, body: JSON.parse(init?.body as string) as unknown };
}

describe('the filters', () => {
	it('reads every filter the address turns on, and nothing from any other address', () => {
		expect(FILTERS.flatMap(({ value }) => filtersOf(value))).toEqual(['answered', 'turned_away', 'fix_this', 'write_about_this']);
		expect(filtersOf('answered,fix-this')).toEqual(['answered', 'fix_this']);
		expect(filtersOf(undefined)).toEqual([]);
		expect(filtersOf('constructor')).toEqual([]);
		expect(listHref('answered,fix-this')).toBe('/questions?show=answered,fix-this');
		expect(listHref('constructor')).toBe('/questions');
		expect(listHref()).toBe('/questions');
	});

	it('turns one on or off and keeps the others', () => {
		expect(withFilter(undefined, 'fix-this')).toBe('fix-this');
		expect(withFilter('fix-this', 'answered')).toBe('answered,fix-this');
		expect(withFilter('answered,fix-this', 'answered')).toBe('fix-this');
		expect(withFilter('constructor,fix-this', 'fix-this')).toBe('');
	});
});

describe('outcomeLabel', () => {
	it('says what became of a question, and what it was turned away as', () => {
		expect(outcomeLabel(line('answered', 'product'))).toBe('Answered');
		expect(outcomeLabel(line('not_covered', 'product'))).toBe('The site doesn’t say');
		expect(outcomeLabel(line('turned_away', 'care'))).toBe('Turned away: Care in pregnancy or birth');
		expect(outcomeLabel(line('failed'))).toBe('Failed');
		expect(kindLabel(undefined)).toBe('Not sorted');
	});
});

describe('spentLine', () => {
	it('states what is spent of the limit in dollars', () => {
		expect(spentLine({ spentNanoUsd: 1_234_000_000, limitNanoUsd: 50_000_000_000 })).toBe('$1.23 of $50.00');
	});
});

describe('questionFacts', () => {
	it('names the models, their hosts and their costs', () => {
		expect(questionFacts(question)).toEqual([
			{ label: 'Kind', value: 'DoulaCloud' },
			{ label: 'Asked by', value: 'Typing' },
			{ label: 'Sorted by', value: 'google/gemini-decision-2, $0.00012' },
			{ label: 'Answered by', value: 'deepseek/deepseek-v4.1-flash-1214, Fireworks, $0.0025' },
			{ label: 'Source version', value: 'abc123' }
		]);
	});

	it('says which question was pressed, why one failed, and where no model ran', () => {
		const facts = questionFacts({
			...question,
			pressedName: 'cost',
			failure: 'sort_unsure',
			sorted: { model: 'm', costNanoUsd: 400 },
			answered: undefined
		});
		expect(facts).toContainEqual({ label: 'Asked by', value: 'Pressing “cost”' });
		expect(facts).toContainEqual({ label: 'Why it failed', value: 'sort unsure' });
		expect(facts).toContainEqual({ label: 'Sorted by', value: 'm, less than $0.000001' });
		expect(facts).toContainEqual({ label: 'Answered by', value: 'No model' });
		expect(questionFacts({ ...question, sorted: undefined })).toContainEqual({ label: 'Sorted by', value: 'No model' });
	});
});

describe('pageLink', () => {
	it('links a page of the site, and names the Facts file', () => {
		expect(pageLink('/pricing')).toEqual({ label: '/pricing', href: 'https://doula.cloud/pricing' });
		expect(pageLink('facts')).toEqual({ label: 'The Facts file' });
	});
});

describe('markFacts', () => {
	it('says who marked it, when, and what became of the issue', () => {
		const mark = { mark: 'write_about_this', markedBy: 'Mark Goho', markedAt: askedAt } as const;
		const facts = [
			{ label: 'Marked by', value: 'Mark Goho' },
			{ label: 'Marked', value: 'December 20, 2026 at 10:30 AM EST' }
		];
		expect(markFacts(mark)).toEqual(facts);
		const url = 'https://github.com/acme/feedback/issues/9';
		expect(markFacts({ ...mark, issue: { state: 'opened', number: 9, url, attempts: 0 } })).toEqual([
			...facts,
			expect.objectContaining({ label: 'GitHub issue', value: 'Issue #9', href: url })
		]);
	});
});

describe('withMarks', () => {
	it('changes the marks of the question’s own row', () => {
		const row: QuestionSummary = { id: 'q-1', question: 'What does it cost?', askedAt, outcome: 'answered', marks: [] };
		const marked = { ...question, marks: [{ mark: 'fix_this', markedBy: 'Mark', markedAt: askedAt } as const] };
		expect(withMarks(row, marked).marks).toEqual(['fix_this']);
		const other = { ...row, id: 'q-2' };
		expect(withMarks(other, marked)).toBe(other);
	});
});

describe('the calls', () => {
	it('searches with the words in the body, never the address', async () => {
		const page = { items: [], hasMore: false, spentNanoUsd: 0, limitNanoUsd: 1 };
		const fetcher = answering(200, page);
		await expect(searchQuestions(['answered'], 'twins', 'c-2', fetcher)).resolves.toEqual({ kind: 'ok', value: page });
		expect(sent(fetcher)).toEqual({
			path: '/api/questions/search',
			method: 'POST',
			body: { filters: ['answered'], words: 'twins', cursor: 'c-2' }
		});
	});

	it('reads one question', async () => {
		const fetcher = answering(200, question);
		await expect(readQuestion('q-1', fetcher)).resolves.toEqual({ kind: 'ok', value: question });
		expect(fetcher).toHaveBeenCalledWith('/api/questions/q-1', { credentials: 'include' });
	});

	it('marks a question, and points a refused note at its field', async () => {
		const fetcher = answering(400, { code: 'INVALID_ARGUMENT', message: 'Enter what to fix', details: { note: 'Enter what to fix' } });
		await expect(sendMark('q-1', { mark: 'fix_this', on: true, note: '' }, 'k', fetcher)).resolves.toEqual({
			kind: 'refused',
			errors: [{ targetId: 'fix-note', message: 'Enter what to fix' }]
		});
		expect(sent(fetcher)).toEqual({ path: '/api/questions/q-1/marks', method: 'POST', body: { mark: 'fix_this', on: true, note: '' } });
	});

	it('deletes a question with the others chosen', async () => {
		const fetcher = answering(200, { deleted: 2 });
		await expect(sendQuestionDeletion('q-1', ['q-2'], 'k', fetcher)).resolves.toEqual({ kind: 'ok', value: { deleted: 2 } });
		expect(sent(fetcher)).toEqual({ path: '/api/questions/q-1/deletion', method: 'POST', body: { others: ['q-2'] } });
	});
});
