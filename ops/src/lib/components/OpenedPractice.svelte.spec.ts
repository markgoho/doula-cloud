import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import OpenedPractice from './OpenedPractice.svelte';
import { PracticeLists } from '../practiceLists.ts';
import { answering, onePage, row } from './practiceRows.testing.ts';

const asked = { requestedAt: '2026-12-01T10:00:00Z', finalizesAt: '2026-12-31T10:00:00Z' } as const;
const none = { status: 200, body: { items: [], hasMore: false } };

function opened(fetcher: typeof fetch, practiceId = 'p-1', lists = new PracticeLists(vi.fn(), fetcher)) {
	return render(OpenedPractice, { lists, practiceId });
}

describe('OpenedPractice', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('shows a Practice with its acts and its facts in groups, and the way back', async () => {
		await opened(onePage(row('p-1', 'Rooted Birth Collective')));

		await expect.element(page.getByRole('heading', { level: 1, name: 'Rooted Birth Collective' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Back to Practices' })).toHaveAttribute('href', '/practices');
		for (const heading of ['Owner', 'Credits', 'Stripe', 'Signup']) {
			await expect.element(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
		}
		await expect.element(page.getByText('renata@example.com')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Refund Credits' })).toHaveAttribute('href', '/practices/p-1/refund');
		await expect.element(page.getByRole('link', { name: 'Give a founding grant' })).toHaveAttribute('href', '/practices/p-1/founding-grant');
		await expect.element(page.getByRole('link', { name: 'Mark for testing' })).toHaveAttribute('href', '/practices/p-1/for-testing');
		await expect.element(page.getByRole('link', { name: 'Delete', exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByText('For testing', { exact: true })).not.toBeInTheDocument();
	});

	it('offers to unmark and delete a Practice for testing, no grant to one that holds one, and its open Feedback', async () => {
		const foundingGrant = { credits: 9, givenBy: 'Mark Goho', givenAt: '2026-09-15T10:00:00Z' };
		await opened(onePage(row('p-1', 'Walk Leftover', { forTesting: true, foundingGrant, openFeedback: 2 })));

		await expect.element(page.getByText('For testing', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: '2 open Feedback' })).toHaveAttribute('href', '/feedback');
		await expect.element(page.getByRole('link', { name: 'Unmark for testing' })).toHaveAttribute('href', '/practices/p-1/for-testing');
		await expect.element(page.getByRole('link', { name: 'Delete', exact: true })).toHaveAttribute('href', '/practices/p-1/deletion');
		await expect.element(page.getByRole('link', { name: 'Give a founding grant' })).not.toBeInTheDocument();
	});

	it('says when a Deletion was asked for and finalizes, and offers no second one', async () => {
		await opened(onePage(row('p-1', 'Walk Pending', { forTesting: true, deletion: { ...asked, standing: 'pending_deletion' } })));

		await expect.element(page.getByText('Deletion asked for')).toBeVisible();
		await expect.element(page.getByText('Asked for December 1, 2026')).toBeVisible();
		await expect.element(page.getByText('Finalizes December 31, 2026')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Delete', exact: true })).not.toBeInTheDocument();
	});

	it('finds a deleted Practice at the same address, and offers it no act', async () => {
		const deletion = { ...asked, standing: 'deleted', deletedAt: '2026-12-31T10:05:00Z' } as const;
		const fetcher = answering(none, { status: 200, body: { items: [row('d-1', 'Closed Doulas', { deletion })], hasMore: false } });

		await opened(fetcher, 'd-1');

		await expect.element(page.getByRole('heading', { level: 1, name: 'Closed Doulas' })).toBeVisible();
		await expect.element(page.getByText('Deleted December 31, 2026')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Refund Credits' })).not.toBeInTheDocument();
	});

	it('reads the deleted list first, and leads back to it, where that is the list it came from', async () => {
		const fetcher = onePage(row('d-1', 'Closed Doulas'));
		const lists = new PracticeLists(vi.fn(), fetcher);
		lists.shown = 'deleted';

		await opened(fetcher, 'd-1', lists);

		await expect.element(page.getByRole('heading', { level: 1, name: 'Closed Doulas' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Back to Practices' })).toHaveAttribute('href', '/practices?show=deleted');
		expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/practices/deleted', { credentials: 'include' });
	});

	it('says the last contact of one opened from the dormant list', async () => {
		const quiet = { id: 'p-1', name: 'Quiet Hills', signedUpAt: '2023-05-01T14:00:00Z', balance: 4, forTesting: false };
		const fetcher = answering({ status: 200, body: { items: [quiet], hasMore: false } }, { status: 200, body: { items: [row('p-1', 'Quiet Hills')], hasMore: false } });
		const lists = new PracticeLists(vi.fn(), fetcher);
		await lists.dormant.open();

		await opened(fetcher, 'p-1', lists);

		await expect.element(page.getByText('Last contact: never')).toBeVisible();
	});

	it('reads on until it finds a Practice that is not on the first page', async () => {
		const fetcher = answering(
			{ status: 200, body: { items: [row('p-1', 'First')], hasMore: true, nextCursor: 'c-2' } },
			{ status: 200, body: { items: [row('p-2', 'Second')], hasMore: false } }
		);

		await opened(fetcher, 'p-2');

		await expect.element(page.getByRole('heading', { level: 1, name: 'Second' })).toBeVisible();
		expect(fetcher).toHaveBeenLastCalledWith('/api/practices?cursor=c-2', { credentials: 'include' });
	});

	it('says when no Practice has that address', async () => {
		await opened(answering(none, none), 'nope');

		await expect.element(page.getByText('No such Practice.')).toBeVisible();
	});

	it('shows a refusal, and does not say the Practice is missing', async () => {
		const fetcher = answering({ status: 500, body: { message: 'broken' } });
		await opened(fetcher);

		await expect.element(page.getByText('Sorry, there is a problem with the service. Try again later.')).toBeVisible();
		await expect.element(page.getByText('No such Practice.')).not.toBeInTheDocument();
		expect(fetcher).toHaveBeenCalledOnce();
	});

	it('hands an ended session back once', async () => {
		const onsignedout = vi.fn();
		const fetcher = answering({ status: 401, body: { message: 'ended' } });

		await opened(fetcher, 'p-1', new PracticeLists(onsignedout, fetcher));

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
		expect(fetcher).toHaveBeenCalledOnce();
	});

	it('fits a narrow screen', async () => {
		await page.viewport(320, 700);
		await opened(onePage(row('p-1', 'Rooted Birth Collective', { forTesting: true, deletion: { ...asked, standing: 'finalize_overdue' } })));

		await expect.element(page.getByRole('heading', { level: 1, name: 'Rooted Birth Collective' })).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});
});
