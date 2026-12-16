/* eslint-disable unicorn/no-null -- doula-ops answers null for a field with nothing in it */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import PracticeList from './PracticeList.svelte';
import type { PracticeRow } from '../practices.ts';

function row(id: string, name: string, grant: PracticeRow['foundingGrant'] = null): PracticeRow {
	return {
		id,
		name,
		signedUpAt: '2026-09-14T15:00:00Z',
		owners: [{ name: 'Renata Alvarez', email: 'renata@example.com' }],
		staffCount: 3,
		stripeConnect: { connected: false, cardPayments: 'unsupported', payouts: 'unsupported', requirementsDue: [], updatedAt: null },
		creditsHeld: 12,
		engagementsStarted: 2,
		foundingGrant: grant,
		deletion: null,
		source: null,
		openFeedback: 0,
		forTesting: false
	};
}

function answering(...bodies: { status: number; body: unknown }[]) {
	const fetcher = vi.fn<typeof fetch>();
	for (const { status, body } of bodies) {
		fetcher.mockResolvedValueOnce(Response.json(body, { status }));
	}
	return fetcher;
}

describe('PracticeList', () => {
	// DataTable shows its table only where the container is wide enough to hold it.
	beforeEach(() => page.viewport(1440, 800));

	it('shows each Practice as a table row with its fields', async () => {
		const fetcher = answering({ status: 200, body: { items: [row('p-1', 'Rooted Birth Collective')], hasMore: false } });

		await render(PracticeList, { fetcher, onsignedout: vi.fn() });

		const headers = page.getByRole('columnheader');
		await expect
			.poll(() => headers.elements().map((header) => header.textContent))
			.toEqual([
				'Practice',
				'Signed up',
				'Owners',
				'Staff',
				'Stripe Connect',
				'Credits held',
				'Engagements started',
				'Founding grant',
				'Deletion',
				'Open Feedback'
			]);
		await expect.element(page.getByRole('rowheader', { name: 'Rooted Birth Collective', exact: true })).toBeVisible();
		await expect.element(page.getByRole('cell', { name: 'Renata Alvarez, renata@example.com' })).toBeVisible();
		await expect.element(page.getByRole('cell', { name: '12 Credits' })).toBeVisible();
		await expect.element(page.getByRole('link')).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
		expect(fetcher).toHaveBeenCalledWith('/api/practices/deleted', { credentials: 'include' });
	});

	it('loads more Practices from the next page', async () => {
		const fetcher = answering(
			{ status: 200, body: { items: [row('p-1', 'First')], hasMore: true, nextCursor: 'c-2' } },
			{ status: 200, body: { items: [row('p-2', 'Second')], hasMore: false } }
		);
		await render(PracticeList, { fetcher, onsignedout: vi.fn() });

		await page.getByRole('button', { name: 'Load more' }).click();

		await expect.element(page.getByRole('rowheader', { name: 'Second', exact: true })).toBeVisible();
		await expect.element(page.getByRole('rowheader', { name: 'First', exact: true })).toBeVisible();
		expect(fetcher).toHaveBeenLastCalledWith('/api/practices/deleted?cursor=c-2', { credentials: 'include' });
		await expect.element(page.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	it('shows each Practice as a record where there is no room for a table', async () => {
		await page.viewport(320, 700);
		const fetcher = answering({ status: 200, body: { items: [row('p-1', 'Rooted Birth Collective')], hasMore: false } });

		await render(PracticeList, { fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByText('Rooted Birth Collective').last()).toBeVisible();
		await expect.element(page.getByRole('columnheader')).not.toBeInTheDocument();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('says when a list holds no Practice', async () => {
		await render(PracticeList, {
			fetcher: answering({ status: 200, body: { items: [], hasMore: false } }),
			onsignedout: vi.fn()
		});

		await expect.element(page.getByText('No Practice has been deleted.')).toBeVisible();
	});

	it('hands an ended session back', async () => {
		const onsignedout = vi.fn();

		await render(PracticeList, { fetcher: answering({ status: 401, body: { message: 'ended' } }), onsignedout });

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
	});

	it('shows a refusal', async () => {
		await render(PracticeList, {
			fetcher: answering({ status: 500, body: { message: 'broken' } }),
			onsignedout: vi.fn()
		});

		await expect.element(page.getByText('Sorry, there is a problem with the service. Try again later.')).toBeVisible();
	});
});
