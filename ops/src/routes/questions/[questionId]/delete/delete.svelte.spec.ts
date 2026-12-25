import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import type { QuestionView } from '#lib/questions.js';
import Page from './+page.svelte';

vi.mock('$app/state', () => ({ page: { params: { questionId: 'q-1' } } }));
vi.mock('$app/paths', () => ({ resolve: (route: string) => route }));
const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

const fetcher = vi.fn<typeof fetch>();

beforeEach(() => {
	fetcher.mockReset();
	vi.stubGlobal('fetch', fetcher);
});

const askedAt = '2026-12-20T15:30:00Z';

function question(others: string[]): QuestionView {
	return {
		id: 'q-1',
		question: 'What does it cost?',
		askedAt,
		outcome: 'answered',
		answer: '$25 a birth.',
		pages: [],
		sourceVersion: 'abc',
		marks: [],
		run: ['q-1', ...others].map((id) => ({ id, question: `Question ${id}`, askedAt, outcome: 'answered' }))
	};
}

function sent(call: number) {
	const init = fetcher.mock.calls[call]![1]!;
	return { body: JSON.parse(init.body as string) as unknown, key: new Headers(init.headers).get('Idempotency-Key') };
}

describe('deleting a question', () => {
	it('deletes it with the others chosen, under a new key once the choice changes', async () => {
		fetcher.mockResolvedValueOnce(Response.json(question(['q-2', 'q-3'])));
		fetcher.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		fetcher.mockResolvedValueOnce(Response.json({ deleted: 2 }));
		await render(Page);
		await expect.element(page.getByText('$25 a birth.')).toBeVisible();
		await expect.element(page.getByRole('checkbox', { name: 'Question q-1' })).not.toBeInTheDocument();

		await page.getByRole('button', { name: 'Delete' }).click();
		await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
		await page.getByRole('checkbox', { name: 'Question q-3' }).click();
		await page.getByRole('button', { name: 'Delete' }).click();

		await expect.element(page.getByRole('heading', { level: 1, name: '2 questions deleted' })).toHaveFocus();
		expect(sent(1).body).toEqual({ others: [] });
		expect(sent(2).body).toEqual({ others: ['q-3'] });
		expect(sent(2).key).not.toBe(sent(1).key);
	});

	it('offers no others when it was asked alone', async () => {
		fetcher.mockResolvedValueOnce(Response.json(question([])));
		fetcher.mockResolvedValueOnce(Response.json({ deleted: 1 }));
		await render(Page);

		await page.getByRole('button', { name: 'Delete' }).click();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Question deleted' })).toBeVisible();
		await expect.element(page.getByRole('checkbox')).not.toBeInTheDocument();
	});

	it('says when it is already gone', async () => {
		fetcher.mockResolvedValueOnce(Response.json({ code: 'NOT_FOUND', message: 'There is no question at this address.' }, { status: 404 }));
		await render(Page);
		await expect.element(page.getByText('There is no question at this address.')).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 1, name: 'Delete a question' })).toBeVisible();
	});

	it('goes to sign-in once the session has ended', async () => {
		fetcher.mockResolvedValueOnce(Response.json({ message: 'ended' }, { status: 401 }));
		await render(Page);
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/sign-in'));
	});
});
