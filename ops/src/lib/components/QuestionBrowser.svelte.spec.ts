import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import QuestionBrowser from './QuestionBrowser.svelte';
import { QuestionList } from '../questionList.svelte.ts';
import type { QuestionPage, QuestionSummary, QuestionView } from '../questions.ts';

const askedAt = '2026-12-20T15:30:00Z';

function summary(id: string, over: Partial<QuestionSummary> = {}): QuestionSummary {
	return { id, question: `Question ${id}`, askedAt, kind: 'product', outcome: 'answered', marks: [], ...over };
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

function refused(status: number, message: string) {
	return Response.json({ code: 'INVALID_ARGUMENT', message }, { status });
}

function browser(fetcher: typeof fetch, filters?: string, questions = new QuestionList(vi.fn(), fetcher)) {
	const onfilter = vi.fn<(filters: string) => void>();
	return { questions, onfilter, screen: render(QuestionBrowser, { questions, filters, onfilter }) };
}

const row = (id: string) => page.getByRole('link', { name: new RegExp(`^Question ${id}`) });

describe('QuestionBrowser', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('lists each question with its time, outcome, marks and the one it followed, and what is spent', async () => {
		const fetcher = answering(() =>
			list([
				summary('q-1', { marks: ['fix_this', 'write_about_this'], previousQuestion: 'What is a Credit?' }),
				summary('q-2', { outcome: 'turned_away', kind: 'law' })
			])
		);

		await browser(fetcher).screen;

		const first = row('q-1');
		await expect.element(first).toHaveAttribute('href', '/questions/q-1');
		await expect.element(first).toHaveTextContent('December 20, 2026 at 10:30 AM EST');
		await expect.element(first).toHaveTextContent('After: What is a Credit?');
		await expect.element(first).toHaveTextContent('Marked: Fix this, Write about this');
		await expect.element(row('q-2')).toHaveTextContent('Turned away: What the law means for a person');
		await expect.element(page.getByText('Spent: $1.50 of $50.00')).toBeVisible();
		await expect.element(page.getByText('2 questions', { exact: true })).toBeVisible();
	});

	it('narrows with boxes, keeping the rows and the search until the new list comes', async () => {
		const slow = Promise.withResolvers<QuestionPage>();
		const fetcher = answering(({ body }) => (String(body?.filters) === 'fix_this' ? list([summary('q-1')]) : slow.promise));
		const { onfilter, questions, screen } = browser(fetcher, 'fix-this');
		const { rerender } = await screen;
		await page.getByRole('searchbox').fill('cost');
		await userEvent.keyboard('{Enter}');
		await expect.element(row('q-1')).toBeVisible();
		const boxes = page.getByRole('group', { name: 'Which questions' });
		await expect.element(boxes.getByRole('checkbox', { name: 'Marked “Fix this”' })).toBeChecked();
		const answered = boxes.getByRole('checkbox', { name: 'Answered' });
		await expect.element(answered).not.toBeChecked();

		await answered.click();
		expect(onfilter).toHaveBeenCalledWith('answered,fix-this');
		await rerender({ filters: 'answered,fix-this' });

		await expect.element(answered).toBeChecked();
		await expect.element(page.getByRole('list')).toHaveAttribute('aria-busy', 'true');
		await expect.element(row('q-1')).toBeVisible();
		slow.resolve(list([summary('q-2'), summary('q-3')], { hasMore: true, nextCursor: 'c-2' }));
		await expect.element(row('q-2')).toBeVisible();
		await expect.element(row('q-1')).not.toBeInTheDocument();
		await expect.element(page.getByText('2 or more questions')).toBeVisible();
		expect(bodyOf(fetcher.mock.lastCall![1])).toEqual({ filters: ['answered', 'fix_this'], words: 'cost' });
		expect(questions.filters).toBe('answered,fix-this');
	});

	it('searches, lets no slower answer to the search before replace it, and clears', async () => {
		const slow = Promise.withResolvers<QuestionPage>();
		const fetcher = answering(({ body }) => {
			if (body?.words === 'twins') return slow.promise;
			return list([summary(body?.words === 'cost' ? 'q-2' : 'q-1')]);
		});
		await browser(fetcher).screen;
		const field = page.getByRole('searchbox', { name: 'Search questions and answers' });

		await field.fill('twins');
		await userEvent.keyboard('{Enter}');
		await field.fill(' cost ');
		await userEvent.keyboard('{Enter}');
		await expect.element(row('q-2')).toBeVisible();
		await expect.element(page.getByText('1 question', { exact: true })).toBeVisible();
		slow.resolve(list([summary('q-3')]));
		await expect.element(row('q-3')).not.toBeInTheDocument();
		expect(document.location.href).not.toContain('cost');

		await page.getByRole('button', { name: 'Clear search' }).click();
		await expect.element(row('q-1')).toBeVisible();
	});

	it('says when none has been asked, and when a filter finds none', async () => {
		const none = answering(() => list([]));
		const { unmount } = await browser(none).screen;
		await expect.element(page.getByText('No question has been asked yet.')).toBeVisible();
		await expect.element(page.getByRole('searchbox')).not.toBeInTheDocument();
		await unmount();

		await browser(none, 'fix-this').screen;
		await expect.element(page.getByText('No questions found.')).toBeVisible();
		await expect.element(page.getByRole('checkbox', { name: 'Marked “Fix this”' })).toBeChecked();
	});

	it('is as it was left when an opened question leads back', async () => {
		const fetcher = answering(({ body }) =>
			body?.cursor === 'c-2' ? list([summary('q-2')]) : list([summary('q-1')], { hasMore: true, nextCursor: 'c-2' })
		);
		const { questions, screen } = browser(fetcher);
		await page.getByRole('searchbox').fill('cost');
		await userEvent.keyboard('{Enter}');
		await page.getByRole('button', { name: 'Show more questions' }).click();
		await expect.element(row('q-2')).toBeVisible();
		const reads = fetcher.mock.calls.length;
		const { unmount } = await screen;
		await unmount();
		const marked: QuestionView = {
			...summary('q-2'),
			answer: '$25 a birth.',
			pages: [],
			sourceVersion: 'abc',
			run: [],
			marks: [{ mark: 'fix_this', markedBy: 'Mark Goho', markedAt: askedAt }]
		};
		questions.marked(marked);

		const { rerender } = await browser(fetcher, undefined, questions).screen;
		await rerender({ returnedFrom: 'q-2' });

		await expect.element(row('q-2')).toHaveFocus();
		await expect.element(row('q-2')).toHaveTextContent('Marked: Fix this');
		await expect.element(page.getByRole('searchbox')).toHaveValue('cost');
		expect(fetcher).toHaveBeenCalledTimes(reads);
	});

	it('has no row to mark or to go back to before the list has come', async () => {
		const never = Promise.withResolvers<QuestionPage>();
		const { questions, screen } = browser(answering(() => never.promise));
		const { rerender } = await screen;

		questions.marked({ ...summary('q-1'), answer: '', pages: [], sourceVersion: '', run: [], marks: [] });
		await questions.more();
		await rerender({ returnedFrom: 'q-1' });

		expect(questions.items).toEqual([]);
		expect(questions.isLoadingMore).toBe(false);
	});

	it('says why a list could not be read, and reads it again when asked', async () => {
		let isDown = true;
		await browser(answering(() => (isDown ? refused(503, 'Try again later.') : list([summary('q-1')])))).screen;
		await expect.element(page.getByText('Try again later.')).toBeVisible();

		isDown = false;
		await page.getByRole('searchbox', { name: 'Search questions and answers' }).click();
		await userEvent.keyboard('{Enter}');
		await expect.element(row('q-1')).toBeVisible();
	});

	it('hands an ended session back', async () => {
		const onsignedout = vi.fn();
		const fetcher = answering(() => refused(401, 'ended'));
		await browser(fetcher, undefined, new QuestionList(onsignedout, fetcher)).screen;

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalled());
	});

	it('keeps a long question inside a 320px page', async () => {
		await page.viewport(320, 700);
		// The panel's own gutter, which the rows' padding reaches into.
		document.body.style.margin = '16px';
		const long = 'supercalifragilistic'.repeat(12);
		await browser(answering(() => list([summary('q-1', { question: long, previousQuestion: long })]))).screen;

		await expect.element(page.getByText(long, { exact: true }).first()).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});
});
