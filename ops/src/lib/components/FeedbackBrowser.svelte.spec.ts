import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import FeedbackBrowser from './FeedbackBrowser.svelte';
import type { FeedbackList, FeedbackSummary } from '../feedback.ts';
import { FeedbackLists } from '../feedbackLists.ts';

const opened: FeedbackSummary['issue'] = { state: 'opened', number: 3, attempts: 0 };
const dead: FeedbackSummary['issue'] = { state: 'dead_lettered', attempts: 8, lastError: '401 Bad credentials', deadLetterReason: 'retries_exhausted' };

function summary(id: string, issue = opened, kind: FeedbackSummary['kind'] = 'not_working'): FeedbackSummary {
	return { id, kind, routeId: '/portal/[clientId]', sentAt: '2026-09-20T15:30:00Z', issue };
}

function answering(...pages: { items: FeedbackSummary[]; nextCursor?: string }[]) {
	const fetcher = vi.fn<typeof fetch>();
	for (const answered of pages) fetcher.mockResolvedValueOnce(Response.json({ ...answered, hasMore: answered.nextCursor !== undefined }));
	return fetcher;
}

function browser(fetcher: typeof fetch, shown: FeedbackList = 'all', onsignedout = vi.fn()) {
	const lists = new FeedbackLists(onsignedout, fetcher);
	const onshow = vi.fn<(list: FeedbackList) => void>();
	return { lists, onshow, screen: render(FeedbackBrowser, { lists, shown, onshow }) };
}

describe('FeedbackBrowser', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('lists each piece by its kind, screen and time, and flags one with no GitHub issue', async () => {
		const fetcher = answering({ items: [summary('f-1', dead), summary('f-2', opened, 'idea_or_request')] });

		await browser(fetcher).screen;

		const first = page.getByRole('link', { name: /^Something is not working/ });
		await expect.element(first).toHaveAttribute('href', '/feedback/f-1');
		for (const fact of ['Client portal, Home', 'September 20, 2026 at 11:30 AM EDT', 'No GitHub issue']) {
			await expect.element(first).toHaveTextContent(fact);
		}
		const second = page.getByRole('link', { name: /^An idea or a request/ });
		await expect.element(second).toHaveTextContent('Issue #3');
		await expect.element(second).not.toHaveTextContent('No GitHub issue');
		expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/feedback', { credentials: 'include' });
	});

	it('narrows to the pieces with no GitHub issue yet, with one box', async () => {
		const { onshow, screen } = browser(answering({ items: [summary('f-1')] }));
		await screen;

		const box = page.getByRole('checkbox', { name: 'No GitHub issue yet' });
		await expect.element(box).toHaveAttribute('href', '/feedback?show=unopened');
		await box.click();
		expect(onshow).toHaveBeenCalledWith('unopened');
	});

	it('widens again when the box is turned off', async () => {
		const fetcher = answering({ items: [summary('f-1', dead)] });
		const { lists, onshow, screen } = browser(fetcher, 'unopened');
		await screen;

		expect(fetcher).toHaveBeenCalledWith('/api/feedback?issue=unopened', { credentials: 'include' });
		expect(lists.shown).toBe('unopened');
		await page.getByRole('checkbox', { name: 'No GitHub issue yet', exact: true }).click();
		expect(onshow).toHaveBeenCalledWith('all');
	});

	it('loads more Feedback on request, and gives the focus back to a piece just left', async () => {
		const fetcher = answering({ items: [summary('f-1')], nextCursor: 'c-2' }, { items: [summary('f-2', opened, 'something_else')] });
		const { lists, screen } = browser(fetcher);
		const { unmount } = await screen;

		await page.getByRole('button', { name: 'Show more Feedback' }).click();
		await expect.element(page.getByRole('link', { name: /^Something else/ })).toBeVisible();
		await unmount();
		await render(FeedbackBrowser, { lists, shown: 'all', returnedFrom: 'f-2', onshow: vi.fn() });

		await expect.element(page.getByRole('link', { name: /^Something else/ })).toHaveFocus();
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('says when none has been sent, with nothing to narrow', async () => {
		await browser(answering({ items: [] })).screen;

		await expect.element(page.getByText('No Feedback has been sent yet.')).toBeVisible();
		await expect.element(page.getByRole('link')).not.toBeInTheDocument();
		await expect.element(page.getByRole('checkbox')).not.toBeInTheDocument();
	});

	it('says when every piece has its issue, and keeps the box', async () => {
		await browser(answering({ items: [] }), 'unopened').screen;

		await expect.element(page.getByText('Every piece has its GitHub issue.')).toBeVisible();
		await expect.element(page.getByRole('checkbox', { name: 'No GitHub issue yet' })).toBeVisible();
	});

	it('hands an ended session back', async () => {
		const onsignedout = vi.fn();

		await browser(vi.fn<typeof fetch>(async () => Response.json({ message: 'ended' }, { status: 401 })), 'all', onsignedout).screen;

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
	});
});
