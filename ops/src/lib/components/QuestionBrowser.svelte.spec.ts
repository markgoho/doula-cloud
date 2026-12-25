import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import QuestionBrowser from './QuestionBrowser.svelte';
import type { MarkView, QuestionPage, QuestionSummary, QuestionView } from '../questions.ts';

const askedAt = '2026-12-20T15:30:00Z';

function summary(id: string, over: Partial<QuestionSummary> = {}): QuestionSummary {
	return { id, question: `Question ${id}`, askedAt, kind: 'product', outcome: 'answered', marks: [], ...over };
}

function view(id: string, over: Partial<QuestionView> = {}): QuestionView {
	return {
		id,
		question: `Question ${id}`,
		askedAt,
		kind: 'product',
		outcome: 'answered',
		answer: 'It costs $25 a birth.',
		pages: [],
		sourceVersion: 'abc123',
		marks: [],
		run: [{ id, question: `Question ${id}`, askedAt, kind: 'product', outcome: 'answered' }],
		...over
	};
}

function list(items: QuestionSummary[], over: Partial<QuestionPage> = {}): QuestionPage {
	return { items, hasMore: false, spentNanoUsd: 1_500_000_000, limitNanoUsd: 50_000_000_000, ...over };
}

type Sent = { path: string; body: Record<string, unknown> | undefined };

function bodyOf(init: RequestInit | undefined): Record<string, unknown> {
	return JSON.parse(init?.body as string) as Record<string, unknown>;
}

function answering(respond: (sent: Sent) => unknown) {
	return vi.fn<typeof fetch>(async (input, init) => {
		const answered = await respond({ path: input as string, body: init?.body === undefined ? undefined : bodyOf(init) });
		return answered instanceof Response ? answered : Response.json(answered);
	});
}

const SEARCH = '/api/questions/search';

function refused(status: number, message: string, details?: Record<string, string>) {
	return Response.json({ code: 'INVALID_ARGUMENT', message, details }, { status });
}

describe('QuestionBrowser', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('lists each question with its time, outcome, marks and the one it followed, and what is spent', async () => {
		const fetcher = answering(() =>
			list([
				summary('q-1', { marks: ['fix_this', 'write_about_this'], previousQuestion: 'What is a Credit?' }),
				summary('q-2', { outcome: 'turned_away', kind: 'law' })
			])
		);

		await render(QuestionBrowser, { fetcher, onsignedout: vi.fn() });

		const first = page.getByRole('link', { name: /^Question q-1/ });
		await expect.element(first).toHaveAttribute('href', '/questions/q-1');
		await expect.element(first).toHaveTextContent('December 20, 2026 at 10:30 AM EST');
		await expect.element(first).toHaveTextContent('After: What is a Credit?');
		await expect.element(first).toHaveTextContent('Marked: Fix this, Write about this');
		await expect
			.element(page.getByRole('link', { name: /^Question q-2/ }))
			.toHaveTextContent('Turned away: What the law means for a person');
		await expect.element(page.getByText('Spent: $1.50 of $50.00')).toBeVisible();
		await expect.element(page.getByText('Choose a question.')).toBeVisible();
	});

	it('narrows by links that mark the one chosen', async () => {
		const fetcher = answering(() => list([summary('q-1')]));

		await render(QuestionBrowser, { slug: 'turned-away', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: 'Turned away', exact: true })).toHaveAttribute('aria-current', 'true');
		await expect.element(page.getByRole('link', { name: 'All', exact: true })).toHaveAttribute('href', '/questions');
		await expect.element(page.getByRole('link', { name: /^Question q-1/ })).toHaveAttribute('href', '/questions/turned-away/q-1');
		expect(bodyOf(fetcher.mock.calls[0]![1])).toEqual({ filter: 'turned_away', words: '' });
	});

	it('searches, lets no slower answer to the search before replace it, and clears', async () => {
		const slow = Promise.withResolvers<QuestionPage>();
		const fetcher = answering(({ body }) => {
			if (body?.words === 'twins') return slow.promise;
			return list([summary(body?.words === 'cost' ? 'q-2' : 'q-1')]);
		});
		await render(QuestionBrowser, { fetcher, onsignedout: vi.fn() });
		const field = page.getByRole('searchbox', { name: 'Search questions and answers' });

		await field.fill('twins');
		await userEvent.keyboard('{Enter}');
		await field.fill(' cost ');
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByRole('link', { name: /^Question q-2/ })).toBeVisible();
		await expect.element(page.getByRole('status')).toHaveTextContent(/^1 question$/);
		slow.resolve(list([summary('q-3')]));
		await expect.element(page.getByRole('link', { name: /^Question q-3/ })).not.toBeInTheDocument();
		expect(document.location.href).not.toContain('cost');

		await page.getByRole('button', { name: 'Clear search' }).click();
		await expect.element(page.getByRole('link', { name: /^Question q-1/ })).toBeVisible();
	});

	it('says how many a search found', async () => {
		const items = [summary('q-1'), summary('q-2')];
		const fetcher = answering(({ body }) => {
			if (body?.words === 'none') return list([]);
			return body?.words === 'many' ? list(items, { hasMore: true, nextCursor: 'c-2' }) : list(items);
		});
		await render(QuestionBrowser, { fetcher, onsignedout: vi.fn() });
		const field = page.getByRole('searchbox');
		for (const [words, found] of [['some', '2 questions'], ['many', '2 or more questions'], ['none', 'No questions']] as const) {
			await field.fill(words);
			await userEvent.keyboard('{Enter}');
			await expect.element(page.getByRole('status')).toHaveTextContent(new RegExp(`^${found}$`));
		}
	});

	it('says when none has been asked, and when a search finds none', async () => {
		const none = answering(() => list([]));
		await render(QuestionBrowser, { fetcher: none, onsignedout: vi.fn() });
		await expect.element(page.getByText('No question has been asked yet.')).toBeVisible();
		await expect.element(page.getByRole('searchbox')).not.toBeInTheDocument();

		await render(QuestionBrowser, { words: 'zebra', fetcher: none, onsignedout: vi.fn() });
		await expect.element(page.getByText('No questions found.')).toBeVisible();
		await expect.element(page.getByRole('searchbox')).toHaveValue('zebra');
	});

	it('loads more on request', async () => {
		const fetcher = answering(({ body }) =>
			body?.cursor === 'c-2' ? list([summary('q-2')]) : list([summary('q-1')], { hasMore: true, nextCursor: 'c-2' })
		);
		await render(QuestionBrowser, { fetcher, onsignedout: vi.fn() });

		await page.getByRole('button', { name: 'Show more questions' }).click();

		await expect.element(page.getByRole('link', { name: /^Question q-2/ })).toBeVisible();
	});

	it('opens a question beside the list, with its pages and the ones asked with it', async () => {
		const run = ['q-0', 'q-1'].map((id) => ({ id, question: `Question ${id}`, askedAt, kind: 'product', outcome: 'answered' }) as const);
		const fetcher = answering(({ path }) =>
			path === SEARCH ? list([summary('q-9')]) : view('q-1', { pages: ['/pricing', 'facts'], run })
		);

		await render(QuestionBrowser, { slug: 'answered', selectedId: 'q-1', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByText('It costs $25 a birth.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: '/pricing' })).toHaveAttribute('href', 'https://doula.cloud/pricing');
		await expect.element(page.getByText('The Facts file')).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Question q-0/ })).toHaveAttribute('href', '/questions/answered/q-0');
		await expect.element(page.getByRole('link', { name: /^Question q-1/ })).toHaveAttribute('aria-current', 'true');
		await expect.element(page.getByRole('link', { name: 'Delete this question' })).toHaveAttribute('href', '/questions/q-1/delete');
	});

	it('marks a question Fix this once it says what to fix, then takes the mark off', async () => {
		let marks: MarkView[] = [];
		const fetcher = answering(({ path, body }) => {
			if (path === SEARCH) return list([summary('q-1'), summary('q-2')]);
			if (!path.endsWith('/marks')) return view('q-1', { marks });
			if (body?.note === '') return refused(400, 'Enter what to fix', { note: 'Enter what to fix' });
			marks = body?.on === true
				? [{ mark: 'fix_this', note: String(body.note), markedBy: 'Mark Goho', markedAt: askedAt, issue: { state: 'pending', attempts: 0 } }]
				: [];
			return { mark: 'fix_this', on: body?.on };
		});
		await render(QuestionBrowser, { selectedId: 'q-1', fetcher, onsignedout: vi.fn() });

		await page.getByRole('button', { name: 'Mark “Fix this”' }).click();
		const note = page.getByRole('textbox', { name: 'What to fix' });
		await expect.element(note).toHaveAttribute('aria-invalid', 'true');

		await note.fill('The price changed.');
		await page.getByRole('button', { name: 'Mark “Fix this”' }).click();

		await expect.element(page.getByText('The price changed.')).toBeVisible();
		await expect.element(page.getByText('Waiting to open')).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Question q-1/ })).toHaveTextContent('Marked: Fix this');
		await expect.element(page.getByRole('button', { name: 'Take off “Fix this”' })).toHaveFocus();

		await page.getByRole('button', { name: 'Take off “Fix this”' }).click();

		await expect.element(note).toHaveValue('');
		await expect.element(page.getByRole('link', { name: /^Question q-1/ })).not.toHaveTextContent('Marked');
	});

	it('marks a question Write about this with no note, before the list has come', async () => {
		let marks: MarkView[] = [];
		const never = Promise.withResolvers<QuestionPage>();
		const fetcher = answering(({ path }) => {
			if (path === SEARCH) return never.promise;
			if (!path.endsWith('/marks')) return view('q-1', { marks });
			marks = [{ mark: 'write_about_this', markedBy: 'Mark Goho', markedAt: askedAt }];
			return { mark: 'write_about_this', on: true };
		});
		await render(QuestionBrowser, { selectedId: 'q-1', fetcher, onsignedout: vi.fn() });

		await page.getByRole('button', { name: 'Mark “Write about this”' }).click();

		await expect.element(page.getByText('Mark Goho')).toBeVisible();
		const [, init] = fetcher.mock.calls.find(([path]) => (path as string).endsWith('/marks'))!;
		expect(bodyOf(init)).toEqual({ mark: 'write_about_this', on: true });
	});

	it('shows a refused question, even when none is left', async () => {
		const fetcher = answering(({ path }) => (path === SEARCH ? list([]) : refused(404, 'There is no question at this address.')));

		await render(QuestionBrowser, { selectedId: 'gone', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByText('There is no question at this address.')).toBeVisible();
	});

	it.each([SEARCH, '/api/questions/q-1', '/api/questions/q-1/marks'])('hands an ended session back from %s', async (ended) => {
		const onsignedout = vi.fn();
		const fetcher = answering(({ path }) => {
			if (path === ended) return refused(401, 'ended');
			return path === SEARCH ? list([summary('q-1')]) : view('q-1');
		});

		await render(QuestionBrowser, { selectedId: 'q-1', fetcher, onsignedout });
		if (ended.endsWith('/marks')) await page.getByRole('button', { name: 'Mark “Write about this”' }).click();

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalled());
	});

	it('shows the opened question as the page at 320px, with a way back and nothing past the edge', async () => {
		await page.viewport(320, 700);
		const long = 'supercalifragilistic'.repeat(12);
		const fetcher = answering(({ path }) =>
			path === SEARCH ? list([summary('q-1', { question: long })]) : view('q-1', { question: long, answer: long, pages: [`/${long}`] })
		);

		await render(QuestionBrowser, { slug: 'fix-this', selectedId: 'q-1', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByRole('heading', { name: long })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Fix this', exact: true })).toHaveAttribute('href', '/questions/fix-this');
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});
});
