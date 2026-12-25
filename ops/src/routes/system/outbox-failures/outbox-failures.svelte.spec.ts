import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import ListPage from './+page.svelte';
import RowPage from './[outbox]/[rowId]/+page.svelte';

const appPage = vi.hoisted(() => ({ params: { outbox: 'low_credit_outbox', rowId: 'r-1' } as { outbox?: string; rowId?: string } }));
vi.mock('$app/state', () => ({ page: appPage }));
const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

const fetcher = vi.fn<typeof fetch>();

beforeEach(() => {
	fetcher.mockReset();
	goto.mockReset();
	vi.stubGlobal('fetch', fetcher);
});

const sendable = { outbox: 'low_credit_outbox', id: 'r-1', attempts: 5, failedAt: '2026-12-03T19:04:00Z' };

describe('the failed rows', () => {
	it('links each row that can be sent again, and says why the others can’t', async () => {
		fetcher.mockResolvedValueOnce(
			Response.json({
				total: 4,
				items: [
					sendable,
					{ outbox: 'staff_token_mail_outbox', id: 'r-2', attempts: 5, blockedBy: 'token_cleared' },
					{ outbox: 'claim_submissions', id: 'r-3', attempts: 5, blockedBy: 'claim' }
				]
			})
		);

		await render(ListPage);

		await expect
			.element(page.getByRole('link', { name: /^Low credit\s*5 attempts, failed December 3, 2026/ }))
			.toHaveAttribute('href', '/system/outbox-failures/low_credit_outbox/r-1');
		await expect.element(page.getByText('3 of 4')).toBeVisible();
		await expect.element(page.getByText(/Its link was erased when it failed/)).toBeVisible();
		await expect.element(page.getByText(/The Practice sends a Claim again/)).toBeVisible();
		await expect.element(page.getByRole('link', { name: /Staff token mail|Claim submissions/ })).not.toBeInTheDocument();
	});

	it('says when nothing has failed', async () => {
		fetcher.mockResolvedValueOnce(Response.json({ total: 0, items: [] }));

		await render(ListPage);

		await expect.element(page.getByText('No failed rows.')).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 2 })).not.toBeInTheDocument();
	});
});

describe('sending one again', () => {
	it('shows the row, then that it is queued', async () => {
		fetcher
			.mockResolvedValueOnce(Response.json(sendable))
			.mockResolvedValueOnce(Response.json({ outbox: 'low_credit_outbox', queuedAt: '2026-12-25T13:00:00Z' }));
		await render(RowPage);
		await expect.element(page.getByRole('heading', { level: 1, name: 'Send this row again' })).toBeVisible();
		await expect.element(page.getByText('December 3, 2026 at 2:04 PM EST')).toBeVisible();

		await page.getByRole('button', { name: 'Send again' }).click();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Queued to send again' })).toBeVisible();
		await expect.element(page.getByText('Within about 5 minutes')).toBeVisible();
	});

	it('says why it was refused', async () => {
		const message = 'This row was not queued.';
		fetcher.mockResolvedValueOnce(Response.json(sendable)).mockResolvedValueOnce(Response.json({ code: 'CONFLICT', message }, { status: 409 }));
		await render(RowPage);

		await page.getByRole('button', { name: 'Send again' }).click();

		await expect.element(page.getByText(message)).toBeVisible();
	});

	it('offers nothing for a row whose link was erased', async () => {
		fetcher.mockResolvedValueOnce(Response.json({ ...sendable, blockedBy: 'token_cleared' }));

		await render(RowPage);

		await expect.element(page.getByRole('heading', { level: 1, name: 'This row can’t be sent again' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send again' })).not.toBeInTheDocument();
	});

	it('keeps its heading when the row is not failed any more', async () => {
		appPage.params = {};
		const message = 'This row is not failed any more.';
		fetcher.mockResolvedValueOnce(Response.json({ code: 'NOT_FOUND', message }, { status: 404 }));

		await render(RowPage);

		await expect.element(page.getByRole('heading', { level: 1, name: 'Send a failed row again' })).toBeVisible();
		await expect.element(page.getByText(message)).toBeVisible();
	});

	it('sends a signed-out operator to sign in', async () => {
		fetcher.mockResolvedValueOnce(Response.json({ code: 'UNAUTHORIZED', message: 'Sign in' }, { status: 401 }));

		await render(RowPage);

		await expect.poll(() => goto).toHaveBeenCalledWith('/sign-in');
	});
});
