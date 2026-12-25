/*
 * The three groups of a Doula's Offers page (#4359): what each row says, the
 * fold over Closed, and Load more.
 */
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { Offer } from '#lib/offer.js';
import Page from './+page.svelte';
import { toPageState } from '../../../routeFixture.js';
import { closed, fixture, toAnswer, work } from './page.fixture.js';
import { apiFetchWithSession, pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

interface Group {
	items: Offer[];
	hasMore?: boolean;
	nextCursor?: string;
}

async function setup(groups: Record<string, Group> = {}) {
	const answers: Record<string, Group> = {
		'to-answer': { items: toAnswer },
		work: { items: work },
		closed: { items: closed },
		...groups
	};
	apiFetchWithSession.mockImplementation(async (path: string) => {
		const query = new URL(path, 'https://example.test').searchParams;
		const answer = answers[query.get('cursor') ?? query.get('group')!];
		return answer ? jsonResponse({ hasMore: false, ...answer }) : jsonResponse({ message: 'The page is down' }, 503);
	});
	await render(Page, {});
}

const region = (name: string) => testPage.getByRole('region', { name, exact: true });

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('the groups of her Offers', () => {
	it('draws To answer, Your work and Closed in that order', async () => {
		await setup();

		await expect.element(region('Closed')).toBeVisible();
		const headings = testPage.getByRole('heading', { level: 2 }).elements();
		expect(headings.map((heading) => heading.textContent)).toEqual(['To answer', 'Your work', 'Closed']);
	});

	it('draws no group that has nothing in it', async () => {
		await setup({ 'to-answer': { items: [] }, closed: { items: [] } });

		await expect.element(region('Your work')).toBeVisible();
		await expect.element(region('To answer')).not.toBeInTheDocument();
		await expect.element(region('Closed')).not.toBeInTheDocument();
	});

	it('draws To answer alone', async () => {
		await setup({ work: { items: [] }, closed: { items: [] } });

		await expect.element(region('To answer')).toBeVisible();
		await expect.element(region('Your work')).not.toBeInTheDocument();
	});

	it('says there are none when every group is empty', async () => {
		await setup({ 'to-answer': { items: [] }, work: { items: [] }, closed: { items: [] } });

		await expect.element(testPage.getByText('You have no offers.')).toBeVisible();
	});

	it('says what a job paid and when it ended, and opens to its terms and link', async () => {
		await setup();
		const rows = region('Your work');

		await expect.element(rows.getByText('Due Feb 2027')).toBeVisible();
		await expect.element(rows.getByText('Paid Sep 30, 2026')).toBeVisible();
		await expect.element(rows.getByText('Payment not recorded yet')).toBeVisible();
		await expect.element(rows.getByText('Ended Oct 31, 2026')).toBeVisible();
		await expect.element(rows.getByText('$4,500.00 on Sep 30, 2026, by bank transfer')).not.toBeVisible();

		await rows.getByText('Due Feb 2027').click();
		await expect.element(rows.getByText('$4,500.00 on Sep 30, 2026, by bank transfer')).toBeVisible();
		await expect.element(rows.getByText('Jun 2, 2026')).toBeVisible();
		await expect.element(rows.getByText(work[1]!.terms!)).toBeVisible();

		await rows.getByText('Due Dec 2027', { exact: true }).click();
		await expect
			.element(rows.getByRole('link', { name: 'Open the birth due Dec 2027' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-5');
	});

	it('names the Client where the BFF does, and says a closed Offer’s terms (#4503)', async () => {
		await setup({ closed: { items: [{ ...closed[0]!, terms: 'Backup for the birth' }] } });

		await expect.element(region('Your work').getByText(work[0]!.clientName!)).toBeVisible();
		await expect.element(region('Closed').getByText('Backup for the birth')).toBeVisible();
	});

	it('names a job with no due month by the day it was accepted, with no payment where there is no fee', async () => {
		const erased = { ...work[0]!, clientName: undefined, dueMonth: undefined, amountCents: undefined };
		await setup({
			work: {
				items: [
					{ ...erased, getsWork: 'family_pick' },
					{ ...erased, offerId: 'offer-9', acceptedOn: undefined }
				]
			}
		});
		const rows = region('Your work');

		await expect.element(rows.getByText('Accepted Jul 2, 2026')).toBeVisible();
		await expect.element(rows.getByText('Accepted', { exact: true })).toBeVisible();
		await expect.element(rows.getByText('Payment not recorded yet')).not.toBeInTheDocument();
		await rows.getByText('Accepted Jul 2, 2026').click();
		await expect.element(rows.getByText('Booked on')).toBeVisible();
	});

	it('shows the newest three closed Offers, each with its state, days and fee, and a button for the rest', async () => {
		await setup();
		const rows = region('Closed');

		await expect.element(rows.getByText('Taken by someone else')).toBeVisible();
		await expect.element(rows.getByText('Sent May 5, 2026')).toBeVisible();
		await expect.element(rows.getByText('Closed May 5, 2026')).toBeVisible();
		await expect.element(rows.getByText('No fee for this work')).toBeVisible();
		await expect.element(rows.getByText('Declined')).not.toBeInTheDocument();

		await rows.getByRole('button', { name: 'Show all' }).click();
		await expect.element(rows.getByText('Declined')).toBeVisible();
		await rows.getByRole('button', { name: 'Show fewer' }).click();
		await expect.element(rows.getByText('Declined')).not.toBeInTheDocument();
	});

	it('loads more of one group', async () => {
		await setup({
			work: { items: [work[0]!], hasMore: true, nextCursor: 'older' },
			older: { items: [work[1]!] },
			closed: { items: [{ ...closed[0]!, decidedAt: undefined }], hasMore: true, nextCursor: 'gone' }
		});

		await region('Your work').getByRole('button', { name: 'Load more' }).click();
		await expect.element(region('Your work').getByText('Due Feb 2027')).toBeVisible();

		await region('Closed').getByRole('button', { name: 'Load more' }).click();
		await expect.element(testPage.getByText('We could not load more Offers.')).toBeVisible();
	});

	it('loads more Offers to answer', async () => {
		await setup({ 'to-answer': { items: [toAnswer[0]!], hasMore: true, nextCursor: 'later' }, later: { items: [toAnswer[1]!] } });

		await testPage.getByRole('button', { name: 'Load more' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
		expect(testPage.getByRole('button', { name: 'Accept' }).all()).toHaveLength(2);
	});

	it('keeps Load more of Closed behind the fold', async () => {
		await setup({ closed: { items: closed, hasMore: true, nextCursor: 'older' } });
		const rows = region('Closed');

		await expect.element(rows.getByRole('button', { name: 'Show all' })).toBeVisible();
		await expect.element(rows.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
		await rows.getByRole('button', { name: 'Show all' }).click();
		await expect.element(rows.getByRole('button', { name: 'Load more' })).toBeVisible();
	});
});
