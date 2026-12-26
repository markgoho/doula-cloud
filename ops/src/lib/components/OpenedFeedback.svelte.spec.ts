import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import OpenedFeedback from './OpenedFeedback.svelte';
import type { FeedbackPiece } from '../feedback.ts';

const piece: FeedbackPiece = {
	id: 'f-2',
	kind: 'not_working',
	text: 'The page froze.\n\nI had to reload it.',
	pageUrl: '/portal/x',
	routeId: '/portal/[clientId]',
	appBuild: 'abc1234',
	screenWidth: 320,
	browser: 'Safari 18',
	sentAt: '2026-09-20T15:30:00Z',
	role: 'Client',
	practiceId: 'p-1',
	practiceName: 'Rooted Birth Collective',
	sender: { kind: 'client', name: 'Nadia Haddad', email: 'nadia@example.com' },
	issue: { state: 'opened', number: 17, url: 'https://github.com/acme/feedback/issues/17', attempts: 0 }
};

function opened(body: unknown, status = 200, onsignedout = vi.fn()) {
	const fetcher = vi.fn<typeof fetch>(async () => Response.json(body, { status }));
	return { fetcher, screen: render(OpenedFeedback, { feedbackId: 'f-2', backHref: '/feedback?show=unopened', onsignedout, fetcher }) };
}

describe('OpenedFeedback', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('shows the words with the facts beside them, reading the piece once', async () => {
		const { fetcher, screen } = opened(piece);
		await screen;

		await expect.element(page.getByRole('heading', { level: 1, name: 'Something is not working' })).toBeVisible();
		const words = page.getByText('The page froze.');
		await expect.element(words).toHaveTextContent('I had to reload it.');
		const followUp = page.getByRole('heading', { level: 2, name: 'Follow-up' });
		expect(followUp.element().getBoundingClientRect().left).toBeGreaterThan(words.element().getBoundingClientRect().right);
		await expect.element(page.getByText('Nadia Haddad')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Issue #17' })).toHaveAttribute('href', 'https://github.com/acme/feedback/issues/17');
		await expect.element(page.getByRole('link', { name: 'Rooted Birth Collective' })).toHaveAttribute('href', '/practices/p-1');
		await expect.element(page.getByRole('link', { name: 'Back to Feedback' })).toHaveAttribute('href', '/feedback?show=unopened');
		expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/feedback/f-2', { credentials: 'include' });
	});

	it('says when nothing was written, and why there is no issue', async () => {
		const issue = { state: 'dead_lettered', attempts: 8, lastError: '401 Bad credentials', deadLetterReason: 'retries_exhausted' };
		await opened({ ...piece, text: ' ', issue }).screen;

		await expect.element(page.getByText('Nothing was written.')).toBeVisible();
		await expect.element(page.getByText('No GitHub issue')).toBeVisible();
		await expect.element(page.getByText('Not opened: all 8 attempts failed, and nothing will try again')).toBeVisible();
		await expect.element(page.getByText('401 Bad credentials')).toBeVisible();
	});

	it('shows a refused piece under a heading', async () => {
		const message = 'There is no piece of Feedback at this address.';
		await opened({ code: 'NOT_FOUND', message }, 404).screen;

		await expect.element(page.getByText(message)).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 1, name: 'Feedback' })).toBeVisible();
	});

	it('hands an ended session back', async () => {
		const onsignedout = vi.fn();
		await opened({ message: 'ended' }, 401, onsignedout).screen;

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
	});

	it('puts the facts under the words on a narrow screen', async () => {
		await page.viewport(320, 700);
		await opened({ ...piece, pageUrl: `/practices/${'9f0b7a52-1c1e-'.repeat(4)}/invoices` }).screen;

		await expect.element(page.getByText('The page froze.')).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});
});
