/*
 * The Offers page for an Owner or Admin (#4360): Waiting for an answer and No
 * answer, their own groups above where they are a Doula, and one line where
 * there is nothing.
 */
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { Offer, WaitingWork } from '#lib/offer.js';
import type { NoDoulaItem } from '#lib/practiceLanding.js';
import Page from './+page.svelte';
import { toPageState, type RouteVariant } from '../../../routeFixture.js';
import { asOwner, asOwnerDoula, fixture, toAnswer, unanswered, waiting } from './page.fixture.js';
import { apiFetchWithSession, pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/routePage.js'));

interface Answer {
	items: (Offer | WaitingWork | NoDoulaItem)[];
	hasMore?: boolean;
	nextCursor?: string;
}

interface SetupOptions {
	as?: RouteVariant;
	answers?: Record<string, Answer | undefined>;
}

// Each read by its group, its list or, for a later page, its cursor.
async function setup({ as = asOwner, answers = {} }: SetupOptions = {}) {
	Object.assign(pageState, toPageState({ ...fixture, ...as }));
	const all: Record<string, Answer | undefined> = {
		'to-answer': { items: toAnswer },
		work: { items: [] },
		'offers-waiting': { items: waiting },
		'no-doula-yet': { items: unanswered },
		...answers
	};
	const asked: string[] = [];
	apiFetchWithSession.mockImplementation(async (path: string) => {
		const url = new URL(path, 'https://example.test');
		const list = url.searchParams.get('group') ?? url.pathname.split('/').at(-1)!;
		const read = url.searchParams.get('cursor') ?? list;
		asked.push(list);
		const answer = all[read];
		return answer ? jsonResponse({ hasMore: false, ...answer }) : jsonResponse({ message: 'The page is down' }, 503);
	});
	await render(Page, {});
	return { asked };
}

const region = (name: string) => testPage.getByRole('region', { name, exact: true });
const row = (name: string) => testPage.getByRole('link', { name: new RegExp(`^${name}`) });
const nothing = { 'offers-waiting': { items: [] }, 'no-doula-yet': { items: [] } };

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('the Offers a Practice is waiting on', () => {
	it('is titled Offers and reads no Offers of an Owner who is not a Doula', async () => {
		const { asked } = await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Offers' })).toBeVisible();
		await expect.element(region('Waiting for an answer')).toBeVisible();
		expect(asked.toSorted((a, b) => a.localeCompare(b))).toEqual(['no-doula-yet', 'offers-waiting']);
		expect(region('To answer').query()).toBeNull();
	});

	it('puts each Doula asked under the Client, with when to answer by, on a row that opens the Offers', async () => {
		await setup();
		const first = row('Persephone Vanterpool-Oyelaran');

		await expect.element(first).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-7#offers');
		await expect.element(first).toHaveTextContent('Birth');
		await expect.element(first).toHaveTextContent(/Anne-Marie Ochieng-Whitfield\s*Answer by Aug 5, 2026, 5:30pm/);
		await expect.element(first).toHaveTextContent(/highland-midwifery\.example\.org\s*Answer by Aug 7, 2026, 11:59pm/);
		await expect.element(row('Bo Li')).toHaveTextContent('Postpartum');
	});

	it('says why work with no answer has nobody, who and when', async () => {
		await setup();

		await expect.element(region('No answer')).toBeVisible();
		await expect
			.element(row('Wilhelmina'))
			.toHaveTextContent(/Postpartum, Offer expired\s*Anne-Marie Ochieng-Whitfield\s*Jul 20, 2026/);
		await expect.element(row('Mo Ho')).toHaveTextContent('Birth, care reopened');
		await expect.element(row('Mo Ho')).not.toHaveTextContent('2026');
	});

	it('names an address that did not answer', async () => {
		const address: NoDoulaItem = { ...unanswered[1]!, reason: 'offer_withdrawn', name: 'sam@example.test' };
		await setup({ answers: { 'no-doula-yet': { items: [address] } } });

		await expect.element(row('Mo Ho')).toHaveTextContent(/sam@example\.test\s*Jan 2, 2026/);
	});

	it('says no day for work its cause carries no time of', async () => {
		const unasked: NoDoulaItem = { ...unanswered[1]!, reason: 'not_offered' };
		await setup({ answers: { 'no-doula-yet': { items: [unasked] } } });

		await expect.element(row('Mo Ho')).toHaveTextContent('Birth, not offered');
		await expect.element(row('Mo Ho')).not.toHaveTextContent('2026');
	});

	it('draws no empty group', async () => {
		await setup({ answers: { 'offers-waiting': { items: [] } } });

		await expect.element(region('No answer')).toBeVisible();
		expect(region('Waiting for an answer').query()).toBeNull();
		expect(testPage.getByText('No offers waiting.').query()).toBeNull();
	});

	it('says one line where there is nothing at all', async () => {
		await setup({ answers: nothing });

		await expect.element(testPage.getByText('No offers waiting.')).toBeVisible();
		expect(testPage.getByRole('region').query()).toBeNull();
	});

	it('loads more of each group', async () => {
		await setup({
			answers: {
				'offers-waiting': { items: [waiting[0]!], hasMore: true, nextCursor: 'more-waiting' },
				'more-waiting': { items: [waiting[1]!] },
				'no-doula-yet': { items: [unanswered[0]!], hasMore: true, nextCursor: 'more-closed' }
			}
		});

		await region('Waiting for an answer').getByRole('button', { name: 'Load more' }).click();
		await expect.element(row('Bo Li')).toBeVisible();

		await region('No answer').getByRole('button', { name: 'Load more' }).click();
		await expect.element(testPage.getByRole('alert')).toHaveTextContent('We could not load more Offers.');
	});

	it('says a failed read on its own', async () => {
		await setup({ answers: { 'offers-waiting': undefined } });

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('The page is down');
		expect(region('No answer').query()).toBeNull();
	});

	describe('for an Owner who is also a Doula', () => {
		it('puts their own To answer above, with no badge repeating the heading', async () => {
			const { asked } = await setup({ as: asOwnerDoula });

			await expect.element(region('To answer')).toBeVisible();
			await expect.element(region('Waiting for an answer')).toBeVisible();
			expect(asked.toSorted((a, b) => a.localeCompare(b))).toEqual(['no-doula-yet', 'offers-waiting', 'to-answer', 'work']);
			expect(testPage.getByText('Awaiting a decision').query()).toBeNull();
			const [mine, theirs] = [region('To answer').element(), region('Waiting for an answer').element()];
			expect(mine.compareDocumentPosition(theirs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		});

		it('draws nothing of their own where they have none', async () => {
			await setup({ as: asOwnerDoula, answers: { 'to-answer': { items: [] } } });

			await expect.element(region('Waiting for an answer')).toBeVisible();
			expect(region('To answer').query()).toBeNull();
			expect(testPage.getByText('You have no offers.').query()).toBeNull();
		});
	});
});
