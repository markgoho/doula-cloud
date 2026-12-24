import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import FeedbackBrowser from './FeedbackBrowser.svelte';
import type { FeedbackPiece, FeedbackSummary } from '../feedback.ts';

const opened: FeedbackSummary['issue'] = { state: 'opened', number: 3, attempts: 0 };
const dead: FeedbackSummary['issue'] = { state: 'dead_lettered', attempts: 8, lastError: '401 Bad credentials', deadLetterReason: 'retries_exhausted' };

function summary(id: string, issue = opened, kind: FeedbackSummary['kind'] = 'not_working'): FeedbackSummary {
	return { id, kind, routeId: '/portal/[clientId]', sentAt: '2026-09-20T15:30:00Z', issue };
}

function piece(id: string): FeedbackPiece {
	return {
		id,
		kind: 'not_working',
		text: 'The page froze.',
		pageUrl: '/portal/x',
		routeId: '/portal/[clientId]',
		appBuild: 'abc1234',
		screenWidth: 320,
		browser: 'Safari 18',
		sentAt: '2026-09-20T15:30:00Z',
		role: 'Client',
		practiceName: 'Rooted Birth Collective',
		sender: { kind: 'client', name: 'Nadia Haddad', email: 'nadia@example.com' },
		issue: dead
	};
}

function inputUrl(input: Parameters<typeof fetch>[0]): string {
	if (typeof input === 'string') return input;
	return input instanceof URL ? input.href : input.url;
}

function reading(read: (path: string) => unknown) {
	return vi.fn<typeof fetch>(async (input) => Response.json(read(inputUrl(input))));
}

describe('FeedbackBrowser', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('lists each piece by its kind and time, flags one whose issue did not open, and reads none until one is chosen', async () => {
		const fetcher = reading(() => ({ items: [summary('f-1', dead), summary('f-2', opened, 'idea_or_request')], hasMore: false }));

		await render(FeedbackBrowser, { list: 'all', fetcher, onsignedout: vi.fn() });

		const first = page.getByRole('link', { name: /^Something is not working/ });
		await expect.element(first).toHaveAttribute('href', '/feedback/f-1');
		await expect.element(first).toHaveTextContent('September 20, 2026 at 11:30 AM EDT');
		await expect.element(first).toHaveTextContent('Not opened');
		await expect.element(page.getByRole('link', { name: /^An idea or a request/ })).not.toHaveTextContent('Not opened');
		await expect.element(page.getByText('Choose a piece of Feedback.')).toBeVisible();
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher).toHaveBeenCalledWith('/api/feedback', { credentials: 'include' });
	});

	it('narrows to the pieces whose issue has not opened, by links that mark the one chosen', async () => {
		const fetcher = reading(() => ({ items: [summary('f-1', dead)], hasMore: false }));

		await render(FeedbackBrowser, { list: 'unopened', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: 'Not opened', exact: true })).toHaveAttribute('aria-current', 'true');
		await expect.element(page.getByRole('link', { name: 'All', exact: true })).toHaveAttribute('href', '/feedback');
		await expect.element(page.getByRole('link', { name: /^Something is not working/ })).toHaveAttribute('href', '/feedback/unopened/f-1');
		expect(fetcher).toHaveBeenCalledWith('/api/feedback?issue=unopened', { credentials: 'include' });
	});

	it('opens a piece beside the list, reading it once', async () => {
		const fetcher = reading((path) =>
			path.startsWith('/api/feedback/f-1') ? piece('f-1') : { items: [summary('f-1', dead)], hasMore: false }
		);

		await render(FeedbackBrowser, { list: 'all', selectedId: 'f-1', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByText('The page froze.')).toBeVisible();
		await expect.element(page.getByText('Nadia Haddad, a Client')).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Something is not working/ })).toHaveAttribute('aria-current', 'true');
		expect(fetcher.mock.calls.filter(([path]) => path === '/api/feedback/f-1')).toHaveLength(1);
	});

	it('shows a refused piece', async () => {
		const fetcher = vi.fn<typeof fetch>(async (input) =>
			inputUrl(input) === '/api/feedback/gone'
				? Response.json({ code: 'NOT_FOUND', message: 'There is no piece of Feedback at this address.' }, { status: 404 })
				: Response.json({ items: [summary('f-1')], hasMore: false })
		);

		await render(FeedbackBrowser, { list: 'all', selectedId: 'gone', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByText('There is no piece of Feedback at this address.')).toBeVisible();
	});

	it('loads more Feedback on request', async () => {
		const fetcher = vi.fn<typeof fetch>();
		fetcher.mockResolvedValueOnce(Response.json({ items: [summary('f-1')], hasMore: true, nextCursor: 'c-2' }));
		fetcher.mockResolvedValueOnce(Response.json({ items: [summary('f-2', opened, 'something_else')], hasMore: false }));
		await render(FeedbackBrowser, { list: 'all', fetcher, onsignedout: vi.fn() });

		await page.getByRole('button', { name: 'Show more Feedback' }).click();

		await expect.element(page.getByRole('link', { name: /^Something else/ })).toBeVisible();
	});

	it('says when none has been sent, or when every issue has opened', async () => {
		await render(FeedbackBrowser, { list: 'all', fetcher: reading(() => ({ items: [], hasMore: false })), onsignedout: vi.fn() });
		await expect.element(page.getByText('No Feedback has been sent yet.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Not opened' })).not.toBeInTheDocument();
		await render(FeedbackBrowser, { list: 'unopened', fetcher: reading(() => ({ items: [], hasMore: false })), onsignedout: vi.fn() });
		await expect.element(page.getByText('Every issue has opened.')).toBeVisible();
	});

	it('hands an ended session back', async () => {
		const onsignedout = vi.fn();
		const fetcher = vi.fn<typeof fetch>(async () => Response.json({ message: 'ended' }, { status: 401 }));

		await render(FeedbackBrowser, { list: 'all', fetcher, onsignedout });

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalled());
	});

	it('hands an ended session back when opening a piece', async () => {
		const onsignedout = vi.fn();
		const fetcher = vi.fn<typeof fetch>(async (input) =>
			inputUrl(input) === '/api/feedback/f-1'
				? Response.json({ message: 'ended' }, { status: 401 })
				: Response.json({ items: [summary('f-1')], hasMore: false })
		);

		await render(FeedbackBrowser, { list: 'all', selectedId: 'f-1', fetcher, onsignedout });

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
	});

	it('shows the opened piece as the page on a narrow screen, with a way back', async () => {
		await page.viewport(320, 700);
		const fetcher = reading((path) =>
			path.startsWith('/api/feedback/f-1') ? piece('f-1') : { items: [summary('f-1', dead)], hasMore: false }
		);

		await render(FeedbackBrowser, { list: 'all', selectedId: 'f-1', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: 'All Feedback' })).toHaveAttribute('href', '/feedback');
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});
});
