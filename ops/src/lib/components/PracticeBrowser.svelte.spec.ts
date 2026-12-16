/* eslint-disable unicorn/no-null -- doula-ops answers null for a field with nothing in it */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import PracticeBrowser from './PracticeBrowser.svelte';
import type { PracticeRow } from '../practices.ts';

function row(id: string, name: string, changes: Partial<PracticeRow> = {}): PracticeRow {
	return {
		id,
		name,
		signedUpAt: '2026-09-14T15:00:00Z',
		owners: [{ name: 'Renata Alvarez', email: 'renata@example.com' }],
		staffCount: 3,
		stripeConnect: { connected: true, cardPayments: 'active', payouts: 'active', requirementsDue: [], updatedAt: null },
		creditsHeld: 12,
		engagementsStarted: 2,
		foundingGrant: null,
		deletion: null,
		source: null,
		openFeedback: 0,
		forTesting: false,
		...changes
	};
}

function answering(...bodies: { status: number; body: unknown }[]) {
	const fetcher = vi.fn<typeof fetch>();
	for (const { status, body } of bodies) {
		fetcher.mockResolvedValueOnce(Response.json(body, { status }));
	}
	return fetcher;
}

function onePage(...items: PracticeRow[]) {
	return answering({ status: 200, body: { items, hasMore: false } });
}

describe('PracticeBrowser', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('lists each Practice with its owner, Staff and Credits, each a link to its address', async () => {
		await render(PracticeBrowser, { fetcher: onePage(row('p-1', 'Rooted Birth Collective'), row('p-2', 'Atlas Doulas', { staffCount: 1 })), onsignedout: vi.fn() });

		const rooted = page.getByRole('link', { name: /^Rooted Birth Collective/ });
		await expect.element(rooted).toHaveAttribute('href', '/practices/p-1');
		await expect.element(rooted).toHaveTextContent('Renata Alvarez');
		await expect.element(rooted).toHaveTextContent('3 Staff, 12 Credits');
		await expect.element(page.getByRole('link', { name: /^Atlas Doulas/ })).toHaveTextContent('1 Staff member, 12 Credits');
		await expect.element(page.getByText('Choose a Practice.')).toBeVisible();
	});

	it('marks only what needs the operator, with a pill each', async () => {
		const pending = {
			standing: 'pending_deletion',
			requestedAt: '2026-12-01T10:00:00Z',
			finalizesAt: '2026-12-31T10:00:00Z',
			deletedAt: null
		} as const;
		const needy = row('p-1', 'Needy', {
			stripeConnect: { connected: false, cardPayments: 'unsupported', payouts: 'unsupported', requirementsDue: [], updatedAt: null },
			deletion: pending,
			openFeedback: 2
		});
		const overdue = row('p-3', 'Overdue', { deletion: { ...pending, standing: 'finalize_overdue' } });
		await render(PracticeBrowser, { fetcher: onePage(needy, row('p-2', 'Fine'), overdue), onsignedout: vi.fn() });

		const link = page.getByRole('link', { name: /^Needy/ });
		await expect.element(link).not.toHaveTextContent('Stripe not connected');
		await expect.element(link).toHaveTextContent('Deletion asked for');
		await expect.element(link).toHaveTextContent('2 open Feedback');
		await expect.element(page.getByRole('link', { name: /^Fine/ })).not.toHaveTextContent(/Stripe|Deletion|Feedback/);
	});

	it('says a Practice with two Owners and one with none', async () => {
		const owners = [
			{ name: 'Renata Alvarez', email: 'r@example.com' },
			{ name: 'Maya Okonkwo', email: 'm@example.com' }
		];
		await render(PracticeBrowser, { fetcher: onePage(row('p-1', 'Pair', { owners }), row('p-2', 'Orphan', { owners: [] })), onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: /^Pair/ })).toHaveTextContent('Renata Alvarez and 1 more');
		await expect.element(page.getByRole('link', { name: /^Orphan/ })).toHaveTextContent('No Owner');
	});

	it('opens a Practice beside the list with all its facts and its acts', async () => {
		await render(PracticeBrowser, { selectedId: 'p-1', fetcher: onePage(row('p-1', 'Rooted Birth Collective'), row('p-2', 'Atlas Doulas')), onsignedout: vi.fn() });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Rooted Birth Collective' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Rooted Birth Collective/ })).toHaveAttribute('aria-current', 'true');
		for (const label of ['Signed up', 'Owner', 'Staff', 'Stripe Connect', 'Credits held', 'Engagements started', 'Founding grant', 'Deletion', 'Source', 'Open Feedback']) {
			await expect.element(page.getByRole('term').filter({ hasText: label }).first()).toBeVisible();
		}
		await expect.element(page.getByRole('link', { name: 'Refund Credits' })).toHaveAttribute('href', '/practices/p-1/refund');
		await expect.element(page.getByRole('link', { name: 'Give a founding grant' })).toHaveAttribute('href', '/practices/p-1/founding-grant');
		await expect.element(page.getByRole('link', { name: 'Mark for testing' })).toHaveAttribute('href', '/practices/p-1/for-testing');
		await expect.element(page.getByRole('link', { name: 'Delete' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('link', { name: /^Atlas Doulas/ })).toBeVisible();
	});

	it('offers to unmark and delete a Practice for testing, and no grant to one that holds one', async () => {
		const grant = { credits: 9, givenBy: 'Mark Goho', givenAt: '2026-09-15T10:00:00Z' };
		await render(PracticeBrowser, {
			selectedId: 'p-1',
			fetcher: onePage(row('p-1', 'Walk Leftover', { forTesting: true, foundingGrant: grant })),
			onsignedout: vi.fn()
		});

		await expect.element(page.getByRole('link', { name: 'Unmark for testing' })).toHaveAttribute('href', '/practices/p-1/for-testing');
		await expect.element(page.getByRole('link', { name: 'Delete' })).toHaveAttribute('href', '/practices/p-1/deletion');
		await expect.element(page.getByRole('link', { name: 'Give a founding grant' })).not.toBeInTheDocument();
	});

	it('offers no Delete to a Practice already asked to be deleted', async () => {
		const deletion = {
			standing: 'pending_deletion',
			requestedAt: '2026-12-01T10:00:00Z',
			finalizesAt: '2026-12-31T10:00:00Z',
			deletedAt: null
		} as const;
		await render(PracticeBrowser, {
			selectedId: 'p-1',
			fetcher: onePage(row('p-1', 'Walk Pending', { forTesting: true, deletion })),
			onsignedout: vi.fn()
		});

		await expect.element(page.getByRole('link', { name: 'Unmark for testing' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Delete' })).not.toBeInTheDocument();
	});

	it('reads on until it finds a Practice that is not on the first page', async () => {
		const fetcher = answering(
			{ status: 200, body: { items: [row('p-1', 'First')], hasMore: true, nextCursor: 'c-2' } },
			{ status: 200, body: { items: [row('p-2', 'Second')], hasMore: false } }
		);
		await render(PracticeBrowser, { selectedId: 'p-2', fetcher, onsignedout: vi.fn() });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Second' })).toBeVisible();
		expect(fetcher).toHaveBeenLastCalledWith('/api/practices?cursor=c-2', { credentials: 'include' });
	});

	it('says when no Practice has that address', async () => {
		await render(PracticeBrowser, { selectedId: 'nope', fetcher: onePage(row('p-1', 'First')), onsignedout: vi.fn() });

		await expect.element(page.getByText('No such Practice.')).toBeVisible();
	});

	it('loads more Practices on request', async () => {
		const fetcher = answering(
			{ status: 200, body: { items: [row('p-1', 'First')], hasMore: true, nextCursor: 'c-2' } },
			{ status: 200, body: { items: [row('p-2', 'Second')], hasMore: false } }
		);
		await render(PracticeBrowser, { fetcher, onsignedout: vi.fn() });

		await page.getByRole('button', { name: 'Show more Practices' }).click();

		await expect.element(page.getByRole('link', { name: /^Second/ })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Show more Practices' })).not.toBeInTheDocument();
	});

	it('shows the opened Practice as the page where there is no room for two columns, with a way back', async () => {
		await page.viewport(320, 700);
		await render(PracticeBrowser, { selectedId: 'p-1', fetcher: onePage(row('p-1', 'Rooted Birth Collective')), onsignedout: vi.fn() });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Rooted Birth Collective' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'All Practices' })).toHaveAttribute('href', '/practices');
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('shows the list as the page where there is no room for two columns', async () => {
		await page.viewport(320, 700);
		await render(PracticeBrowser, { fetcher: onePage(row('p-1', 'Rooted Birth Collective')), onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: /^Rooted Birth Collective/ })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'All Practices' })).not.toBeInTheDocument();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('says when no Practice has signed up', async () => {
		await render(PracticeBrowser, { fetcher: onePage(), onsignedout: vi.fn() });

		await expect.element(page.getByText('No Practice has signed up yet.')).toBeVisible();
	});

	it('hands an ended session back', async () => {
		const onsignedout = vi.fn();

		await render(PracticeBrowser, { fetcher: answering({ status: 401, body: { message: 'ended' } }), onsignedout });

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
	});

	it('shows a refusal', async () => {
		await render(PracticeBrowser, { fetcher: answering({ status: 500, body: { message: 'broken' } }), onsignedout: vi.fn() });

		await expect.element(page.getByText('Sorry, there is a problem with the service. Try again later.')).toBeVisible();
	});
});
