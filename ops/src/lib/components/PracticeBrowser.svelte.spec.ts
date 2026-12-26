import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import PracticeBrowser from './PracticeBrowser.svelte';
import { PracticeLists } from '../practiceLists.ts';
import type { PracticeListKind } from '../practices.ts';
import { answering, onePage, row } from './practiceRows.testing.ts';

function browser(fetcher: typeof fetch, shown: PracticeListKind = 'live', { onsignedout = vi.fn(), returnedFrom }: { onsignedout?: () => void; returnedFrom?: string } = {}) {
	const lists = new PracticeLists(onsignedout, fetcher);
	const onshow = vi.fn<(kind: PracticeListKind) => void>();
	return { lists, onshow, screen: render(PracticeBrowser, { lists, shown, returnedFrom, onshow }) };
}

const twoPages = () =>
	answering(
		{ status: 200, body: { items: [row('p-1', 'First')], hasMore: true, nextCursor: 'c-2' } },
		{ status: 200, body: { items: [row('p-2', 'Second')], hasMore: false } }
	);

describe('PracticeBrowser', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('lists each Practice with its Owner, Staff and Credits, each a link to its page', async () => {
		await browser(onePage(row('p-1', 'Rooted Birth Collective'), row('p-2', 'Atlas Doulas', { staffCount: 1, forTesting: true }))).screen;

		const rooted = page.getByRole('link', { name: /^Rooted Birth Collective/ });
		await expect.element(rooted).toHaveAttribute('href', '/practices/p-1');
		for (const fact of ['Renata Alvarez', '3 Staff', '12 Credits']) await expect.element(rooted).toHaveTextContent(fact);
		await expect.element(rooted).not.toHaveTextContent('For testing');
		await expect.element(page.getByRole('link', { name: /^Atlas Doulas/ })).toHaveTextContent('For testing');
	});

	it('marks only what needs the operator, with one badge', async () => {
		const deletion = { standing: 'pending_deletion', requestedAt: '2026-12-01T10:00:00Z', finalizesAt: '2026-12-31T10:00:00Z' } as const;
		await browser(onePage(row('p-1', 'Needy', { deletion, openFeedback: 2 }), row('p-2', 'Fine'), row('p-3', 'Heard', { openFeedback: 2 }))).screen;

		await expect.element(page.getByRole('link', { name: /^Needy/ })).toHaveTextContent('Deletion asked for');
		await expect.element(page.getByRole('link', { name: /^Heard/ })).toHaveTextContent('2 open Feedback');
		await expect.element(page.getByRole('link', { name: /^Fine/ })).not.toHaveTextContent(/Deletion|Feedback/);
	});

	it('shows one of three lists at a time, chosen on the track', async () => {
		const { onshow, screen } = browser(onePage(row('p-1', 'Rooted')));
		await screen;

		await expect.element(page.getByRole('link', { name: 'Active' })).toHaveAttribute('aria-current', 'true');
		await expect.element(page.getByRole('link', { name: 'Deleted' })).toHaveAttribute('href', '/practices?show=deleted');
		await page.getByRole('link', { name: 'Dormant' }).click();
		expect(onshow).toHaveBeenCalledWith('dormant');
	});

	it('leads to the two-factor reset, for a person on a call', async () => {
		await browser(onePage()).screen;

		await expect.element(page.getByRole('link', { name: 'Reset two-factor authentication' })).toHaveAttribute('href', '/staff');
	});

	it('loads more Practices on request', async () => {
		await browser(twoPages()).screen;

		await page.getByRole('button', { name: 'Show more Practices' }).click();

		await expect.element(page.getByRole('link', { name: /^Second/ })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Show more Practices' })).not.toBeInTheDocument();
	});

	it('puts the focus back on the Practice just left, in the list as it was', async () => {
		const fetcher = twoPages();
		const { lists, screen } = browser(fetcher);
		const { unmount } = await screen;
		await page.getByRole('button', { name: 'Show more Practices' }).click();
		await expect.element(page.getByRole('link', { name: /^Second/ })).toBeVisible();
		await unmount();

		await render(PracticeBrowser, { lists, shown: 'live', returnedFrom: 'p-2', onshow: vi.fn() });

		await expect.element(page.getByRole('link', { name: /^Second/ })).toHaveFocus();
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('fits a narrow screen', async () => {
		await page.viewport(320, 700);
		// The panel's own gutter, which the rows' padding reaches into.
		document.body.style.margin = '16px';
		await browser(onePage(row('p-1', 'Rooted Birth Collective', { forTesting: true, openFeedback: 2 }))).screen;

		await expect.element(page.getByRole('link', { name: /^Rooted Birth Collective/ })).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('lists dormant Practices by their Credits and last contact', async () => {
		const fetcher = onePage({ id: 'q-1', name: 'Quiet Hills Doulas', signedUpAt: '2023-05-01T14:00:00Z', balance: 4, forTesting: true });
		const { lists, screen } = browser(fetcher, 'dormant');
		await screen;

		const quiet = page.getByRole('link', { name: /^Quiet Hills Doulas/ });
		await expect.element(quiet).toHaveAttribute('href', '/practices/q-1');
		await expect.element(quiet).toHaveTextContent('4 Credits');
		await expect.element(quiet).toHaveTextContent('Last contact: never');
		expect(fetcher).toHaveBeenCalledWith('/api/practices/dormant', { credentials: 'include' });
		expect(lists.shown).toBe('dormant');
	});

	it.each([
		['live', 'No Practice has signed up yet.'],
		['dormant', 'No Practice holds Credits that nobody has used in two years.'],
		['deleted', 'No Practice has been deleted.']
	] as const)('says when the %s list is empty', async (shown, message) => {
		await browser(onePage(), shown).screen;

		await expect.element(page.getByText(message)).toBeVisible();
	});

	it('hands an ended session back', async () => {
		const onsignedout = vi.fn();

		await browser(answering({ status: 401, body: { message: 'ended' } }), 'live', { onsignedout }).screen;

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
	});

	it('shows a refusal', async () => {
		await browser(answering({ status: 500, body: { message: 'broken' } })).screen;

		await expect.element(page.getByText('Sorry, there is a problem with the service. Try again later.')).toBeVisible();
	});
});
