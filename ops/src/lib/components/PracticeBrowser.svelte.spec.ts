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

function onePage(...items: unknown[]) {
	return answering({ status: 200, body: { items, hasMore: false } });
}

const live = { list: 'live', onsignedout: vi.fn() } as const;

describe('PracticeBrowser', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('lists each Practice with its owner and Staff, each a link to its address', async () => {
		await render(PracticeBrowser, {
			...live,
			fetcher: onePage(row('p-1', 'Rooted Birth Collective'), row('p-2', 'Atlas Doulas', { staffCount: 1 }))
		});

		const rooted = page.getByRole('link', { name: /^Rooted Birth Collective/ });
		await expect.element(rooted).toHaveAttribute('href', '/practices/p-1');
		await expect.element(rooted).toHaveTextContent('Renata Alvarez, 3 Staff');
		await expect.element(page.getByRole('link', { name: /^Atlas Doulas/ })).toHaveTextContent('1 Staff member');
		await expect.element(page.getByText('Choose a Practice.')).toBeVisible();
	});

	it('says for testing quietly under the name, the same way on every row', async () => {
		await render(PracticeBrowser, { ...live, fetcher: onePage(row('p-1', 'Walk Leftover', { forTesting: true }), row('p-2', 'Real')) });

		const marked = page.getByRole('link', { name: /^Walk Leftover/ });
		await expect.element(marked).toHaveTextContent('Renata Alvarez, 3 Staff, For testing');
		await expect.element(marked).not.toHaveTextContent('(for testing)');
		await expect.element(page.getByRole('link', { name: /^Real/ })).not.toHaveTextContent('For testing');
	});

	it('marks only what needs the operator, with one badge', async () => {
		const pending = {
			standing: 'pending_deletion',
			requestedAt: '2026-12-01T10:00:00Z',
			finalizesAt: '2026-12-31T10:00:00Z',
			deletedAt: null
		} as const;
		const needy = row('p-1', 'Needy', { deletion: pending, openFeedback: 2 });
		const overdue = row('p-3', 'Overdue', { deletion: { ...pending, standing: 'finalize_overdue' } });
		const feedback = row('p-4', 'Heard', { openFeedback: 2 });
		await render(PracticeBrowser, { ...live, fetcher: onePage(needy, row('p-2', 'Fine'), overdue, feedback) });

		await expect.element(page.getByRole('link', { name: /^Needy/ })).toHaveTextContent('Deletion asked for');
		await expect.element(page.getByRole('link', { name: /^Overdue/ })).toHaveTextContent('Deletion asked for');
		await expect.element(page.getByRole('link', { name: /^Heard/ })).toHaveTextContent('2 open Feedback');
		await expect.element(page.getByRole('link', { name: /^Fine/ })).not.toHaveTextContent(/Deletion|Feedback/);
	});

	it('says a Practice with two Owners and one with none', async () => {
		const owners = [
			{ name: 'Renata Alvarez', email: 'r@example.com' },
			{ name: 'Maya Okonkwo', email: 'm@example.com' }
		];
		await render(PracticeBrowser, { ...live, fetcher: onePage(row('p-1', 'Pair', { owners }), row('p-2', 'Orphan', { owners: [] })) });

		await expect.element(page.getByRole('link', { name: /^Pair/ })).toHaveTextContent('Renata Alvarez and 1 more');
		await expect.element(page.getByRole('link', { name: /^Orphan/ })).toHaveTextContent('No Owner');
	});

	it('narrows the list to Dormant or Deleted by links that mark the one chosen', async () => {
		await render(PracticeBrowser, { ...live, fetcher: onePage(row('p-1', 'Rooted')) });

		await expect.element(page.getByRole('link', { name: 'Active' })).toHaveAttribute('aria-current', 'true');
		await expect.element(page.getByRole('link', { name: 'Dormant' })).toHaveAttribute('href', '/practices/dormant');
		await expect.element(page.getByRole('link', { name: 'Deleted' })).toHaveAttribute('href', '/practices/deleted');
	});

	it('opens a Practice beside the list with its facts and its acts', async () => {
		await render(PracticeBrowser, {
			...live,
			selectedId: 'p-1',
			fetcher: onePage(row('p-1', 'Rooted Birth Collective'), row('p-2', 'Atlas Doulas'))
		});

		await expect.element(page.getByRole('heading', { level: 2, name: 'Rooted Birth Collective' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Rooted Birth Collective/ })).toHaveAttribute('aria-current', 'true');
		for (const fact of ['Signed up', 'Owner', 'Staff', 'Stripe Connect', 'Credits held', 'Engagements started', 'Founding grant', 'Open Feedback']) {
			await expect.element(page.getByRole('term').filter({ hasText: fact }).first()).toBeInTheDocument();
		}
		await expect.element(page.getByText('3 Staff').last()).toBeVisible();
		await expect.element(page.getByText('No open Feedback')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Refund Credits' })).toHaveAttribute('href', '/practices/p-1/refund');
		await expect.element(page.getByRole('link', { name: 'Give a founding grant' })).toHaveAttribute('href', '/practices/p-1/founding-grant');
		await expect.element(page.getByRole('link', { name: 'Mark for testing' })).toHaveAttribute('href', '/practices/p-1/for-testing');
		await expect.element(page.getByRole('link', { name: 'Delete', exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByRole('link', { name: /^Atlas Doulas/ })).toBeVisible();
	});

	it('says Not connected to Stripe where there is no account', async () => {
		const unconnected = { connected: false, cardPayments: 'unsupported', payouts: 'unsupported', requirementsDue: [], updatedAt: null };
		await render(PracticeBrowser, { ...live, selectedId: 'p-1', fetcher: onePage(row('p-1', 'New', { stripeConnect: unconnected })) });

		await expect.element(page.getByText('Not connected to Stripe')).toBeVisible();
	});

	it('offers to unmark and delete a Practice for testing, and no grant to one that holds one', async () => {
		const grant = { credits: 9, givenBy: 'Mark Goho', givenAt: '2026-09-15T10:00:00Z' };
		await render(PracticeBrowser, {
			...live,
			selectedId: 'p-1',
			fetcher: onePage(row('p-1', 'Walk Leftover', { forTesting: true, foundingGrant: grant }))
		});

		await expect.element(page.getByRole('link', { name: 'Unmark for testing' })).toHaveAttribute('href', '/practices/p-1/for-testing');
		await expect.element(page.getByRole('link', { name: 'Delete', exact: true })).toHaveAttribute('href', '/practices/p-1/deletion');
		await expect.element(page.getByRole('link', { name: 'Give a founding grant' })).not.toBeInTheDocument();
	});

	it('offers no Delete to a Practice already asked to be deleted, and says when it finalizes', async () => {
		const deletion = {
			standing: 'pending_deletion',
			requestedAt: '2026-12-01T10:00:00Z',
			finalizesAt: '2026-12-31T10:00:00Z',
			deletedAt: null
		} as const;
		await render(PracticeBrowser, {
			...live,
			selectedId: 'p-1',
			fetcher: onePage(row('p-1', 'Walk Pending', { forTesting: true, deletion }))
		});

		await expect.element(page.getByRole('link', { name: 'Unmark for testing' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Delete', exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByText('Asked for December 1, 2026. Finalizes December 31, 2026')).toBeVisible();
	});

	it('reads on until it finds a Practice that is not on the first page', async () => {
		const fetcher = answering(
			{ status: 200, body: { items: [row('p-1', 'First')], hasMore: true, nextCursor: 'c-2' } },
			{ status: 200, body: { items: [row('p-2', 'Second')], hasMore: false } }
		);
		await render(PracticeBrowser, { ...live, selectedId: 'p-2', fetcher });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Second' })).toBeVisible();
		expect(fetcher).toHaveBeenLastCalledWith('/api/practices?cursor=c-2', { credentials: 'include' });
	});

	it('says when no Practice has that address', async () => {
		await render(PracticeBrowser, { ...live, selectedId: 'nope', fetcher: onePage(row('p-1', 'First')) });

		await expect.element(page.getByText('No such Practice.')).toBeVisible();
	});

	it('loads more Practices on request', async () => {
		const fetcher = answering(
			{ status: 200, body: { items: [row('p-1', 'First')], hasMore: true, nextCursor: 'c-2' } },
			{ status: 200, body: { items: [row('p-2', 'Second')], hasMore: false } }
		);
		await render(PracticeBrowser, { ...live, fetcher });

		await page.getByRole('button', { name: 'Show more Practices' }).click();

		await expect.element(page.getByRole('link', { name: /^Second/ })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Show more Practices' })).not.toBeInTheDocument();
	});

	it('shows the opened Practice as the page where there is no room for two columns, with a way back', async () => {
		await page.viewport(320, 700);
		await render(PracticeBrowser, { ...live, selectedId: 'p-1', fetcher: onePage(row('p-1', 'Rooted Birth Collective')) });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Rooted Birth Collective' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Active' })).toHaveAttribute('href', '/practices');
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('shows the list as the page where there is no room for two columns', async () => {
		await page.viewport(320, 700);
		await render(PracticeBrowser, { ...live, fetcher: onePage(row('p-1', 'Rooted Birth Collective')) });

		await expect.element(page.getByRole('link', { name: /^Rooted Birth Collective/ })).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('says when no Practice has signed up', async () => {
		await render(PracticeBrowser, { ...live, fetcher: onePage() });

		await expect.element(page.getByText('No Practice has signed up yet.')).toBeVisible();
	});

	it('hands an ended session back', async () => {
		const onsignedout = vi.fn();

		await render(PracticeBrowser, { list: 'live', fetcher: answering({ status: 401, body: { message: 'ended' } }), onsignedout });

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
	});

	it('shows a refusal', async () => {
		await render(PracticeBrowser, { ...live, fetcher: answering({ status: 500, body: { message: 'broken' } }) });

		await expect.element(page.getByText('Sorry, there is a problem with the service. Try again later.')).toBeVisible();
	});
});

describe('PracticeBrowser, Dormant', () => {
	beforeEach(() => page.viewport(1440, 800));

	const quiet = { id: 'q-1', name: 'Quiet Hills Doulas', signedUpAt: '2023-05-01T14:00:00Z', balance: 4, lastContactAt: null, forTesting: true };

	it('lists a dormant Practice by its Credits and opens it to its three facts and a way to the Practice', async () => {
		const fetcher = onePage(quiet);
		await render(PracticeBrowser, { list: 'dormant', selectedId: 'q-1', fetcher, onsignedout: vi.fn() });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/dormant', { credentials: 'include' });
		const link = page.getByRole('link', { name: /^Quiet Hills Doulas/ });
		await expect.element(link).toHaveAttribute('href', '/practices/dormant/q-1');
		await expect.element(link).toHaveTextContent('For testing');
		await expect.element(page.getByRole('heading', { level: 1, name: 'Dormant Practices' })).toBeVisible();
		await expect.element(page.getByText('Never')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Open Practice' })).toHaveAttribute('href', '/practices/q-1');
		await expect.element(page.getByRole('link', { name: 'Refund Credits' })).not.toBeInTheDocument();
	});

	it('says when nobody holds Credits unused', async () => {
		await render(PracticeBrowser, { list: 'dormant', fetcher: onePage(), onsignedout: vi.fn() });

		await expect.element(page.getByText('No Practice holds Credits that nobody has used in two years.')).toBeVisible();
	});
});

describe('PracticeBrowser, Deleted', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('lists a deleted Practice, opens its facts and offers it no act', async () => {
		const deleted = row('d-1', 'Closed Doulas', {
			deletion: { standing: 'deleted', requestedAt: '2026-09-15T10:00:00Z', finalizesAt: '2026-10-15T10:00:00Z', deletedAt: '2026-10-15T10:05:00Z' }
		});
		const fetcher = onePage(deleted);
		await render(PracticeBrowser, { list: 'deleted', selectedId: 'd-1', fetcher, onsignedout: vi.fn() });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/deleted', { credentials: 'include' });
		await expect.element(page.getByRole('link', { name: /^Closed Doulas/ })).toHaveAttribute('href', '/practices/deleted/d-1');
		await expect.element(page.getByText('Deleted October 15, 2026')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Refund Credits' })).not.toBeInTheDocument();
	});

	it('says when none has been deleted', async () => {
		await render(PracticeBrowser, { list: 'deleted', fetcher: onePage(), onsignedout: vi.fn() });

		await expect.element(page.getByText('No Practice has been deleted.')).toBeVisible();
	});
});
