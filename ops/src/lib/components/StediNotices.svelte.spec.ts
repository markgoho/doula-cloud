import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import StediNotices from './StediNotices.svelte';

const notice = {
	id: 'n-1',
	practiceName: 'Rooted Birth Collective',
	forTesting: true,
	change: 'withdrawn',
	changedAt: '2026-12-20T15:00:00Z',
	to: 'to@example.com',
	copyTo: 'copy@example.com',
	subject: 'Designated Provider withdrew consent',
	body: 'Hello,\nPlease cancel these enrollment requests:'
};

const recorded = { change: 'withdrawn', sentAt: '2026-12-22T15:00:00Z' };

function serving(owed: unknown, sentStatus = 200, sent: unknown = recorded) {
	return vi.fn<typeof fetch>(async (_, init) =>
		init?.method === 'POST' ? Response.json(sent, { status: sentStatus }) : Response.json(owed)
	);
}

const button = page.getByRole('button', { name: 'Record as sent' });

describe('StediNotices', () => {
	it('shows the email to send, and records it as sent', async () => {
		await render(StediNotices, { fetcher: serving({ total: 1, items: [notice] }), onsignedout: vi.fn() });

		await expect.element(page.getByText('December 20, 2026')).toBeVisible();
		await expect.element(page.getByText('Please cancel these enrollment requests:')).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Open the email' }))
			.toHaveAttribute('href', expect.stringMatching(/^mailto:to@example\.com\?cc=copy/));
		await expect.element(button).toHaveAccessibleDescription('Rooted Birth Collective (for testing)');
		await button.click();

		await expect.element(page.getByRole('heading', { name: 'Notice recorded as sent' })).toHaveFocus();
		await expect.element(page.getByText('December 22, 2026')).toBeVisible();
		await expect.element(button).not.toBeInTheDocument();
	});

	it('keeps the notice and says why when it is refused', async () => {
		const message = 'This notice was already recorded.';
		const fetcher = serving({ total: 1, items: [notice] }, 409, { code: 'CONFLICT', message });
		await render(StediNotices, { fetcher, onsignedout: vi.fn() });

		await button.click();

		await expect.element(page.getByRole('alert')).toHaveTextContent(message);
		await expect.element(button).toBeVisible();
	});

	it('says when only the oldest are listed', async () => {
		await render(StediNotices, { fetcher: serving({ total: 51, items: [notice] }), onsignedout: vi.fn() });

		await expect.element(page.getByText('Oldest 1 of 51')).toBeVisible();
	});

	it('says when nothing is owed', async () => {
		await render(StediNotices, { fetcher: serving({ total: 0, items: [] }), onsignedout: vi.fn() });

		await expect.element(page.getByText('No notices to send.')).toBeVisible();
	});

	it('hands back to sign-in when the session ended before the read', async () => {
		const onsignedout = vi.fn();
		await render(StediNotices, { fetcher: vi.fn<typeof fetch>(async () => Response.json({}, { status: 401 })), onsignedout });

		await expect.poll(() => onsignedout).toHaveBeenCalled();
	});

	it('hands back to sign-in when the session ended before the act', async () => {
		const onsignedout = vi.fn();
		await render(StediNotices, { fetcher: serving({ total: 1, items: [notice] }, 401, {}), onsignedout });

		await button.click();

		await expect.poll(() => onsignedout).toHaveBeenCalled();
	});
});
