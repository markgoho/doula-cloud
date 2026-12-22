/*
 * #2030: Rates is a form. Enter saves, a refused value is said in the
 * error summary and beside its box, and a save says what was saved,
 * read back from the server, "no rate" included. #2080: an emptied box
 * over a stored rate removes it.
 */
import { page as testPage, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import type { Rate } from '#lib/rates.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { engagementId, fixture, fromContract, rates } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

interface SetupOptions {
	isLoadRefused?: boolean;
	isPutRefused?: boolean;
	url?: string;
	engagement?: () => Promise<Response>;
}

/** A rate card the PUTs and DELETEs write into, so the read after a save
 * answers with what was stored, as the BFF does. */
async function setup({
	isLoadRefused = false,
	isPutRefused = false,
	url = fixture.url,
	engagement = () => Promise.resolve(fromContract.respond!(`/engagements/${engagementId}`))
}: SetupOptions = {}) {
	Object.assign(pageState, toPageState({ ...fixture, url }));
	const stored: Rate[] = rates.rates.map((rate) => ({ ...rate }));
	const puts: { kind: string; amountCents: number }[] = [];
	const removals: string[] = [];
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (path.includes('/engagements/')) return engagement();
		if (init?.method === 'DELETE') {
			const kind = path.split('/').at(-1)!;
			removals.push(kind);
			delete stored.find((rate) => rate.kind === kind)!.amountCents;
			return Promise.resolve(jsonResponse({ kind }));
		}
		if (init?.method === 'PUT') {
			if (isPutRefused) return Promise.resolve(jsonResponse({ message: 'amountCents must be a positive integer' }, 400));
			const kind = path.split('/').at(-1)!;
			const { amountCents } = JSON.parse(bodyText(init)) as { amountCents: number };
			puts.push({ kind, amountCents });
			stored.find((rate) => rate.kind === kind)!.amountCents = amountCents;
			return Promise.resolve(jsonResponse({ kind, amountCents }));
		}
		if (isLoadRefused) return Promise.resolve(jsonResponse({ message: 'could not load rates' }, 500));
		return Promise.resolve(jsonResponse({ rates: stored }));
	});
	await render(Page, {});
	return { puts, removals };
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('Rates settings screen (#2030)', () => {
	it('says what each rate is for, in dollars, and that postpartum may stay empty', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Birth rate')).toHaveValue(2500);
		await expect.element(testPage.getByText(/A new birth Contract is drafted at this amount/)).toBeVisible();
		await expect.element(testPage.getByText(/Leave it empty if you do not offer postpartum care/)).toBeVisible();
	});

	it('saves on Enter, and says what was saved, "no rate" included', async () => {
		const { puts } = await setup();

		await testPage.getByLabelText('Birth rate').fill('1800');
		testPage.getByLabelText('Birth rate').element().closest('form')!.requestSubmit();

		await expect
			.element(testPage.getByRole('status').filter({ hasText: 'Rates saved. Birth $1,800.00, postpartum none.' }))
			.toBeVisible();
		expect(puts).toEqual([{ kind: 'birth', amountCents: 180_000 }]);
	});

	it('refuses a value that is not a rate in the summary and beside its box, and sends nothing', async () => {
		const { puts } = await setup();

		await testPage.getByLabelText('Postpartum rate').fill('0');
		await testPage.getByRole('button', { name: 'Save' }).click();

		const message = 'Enter a postpartum rate greater than $0, or leave it empty';
		await expect.element(testPage.getByRole('link', { name: message })).toHaveAttribute('href', '#rate-postpartum');
		await expect.element(testPage.getByRole('link', { name: message })).toBeVisible();
		expect(puts).toEqual([]);
		expect(document.title).toMatch(/^Error: /);
	});

	it('removes a stored rate whose box was emptied, and says "no rate" for it (#2080)', async () => {
		const { puts, removals } = await setup();

		await testPage.getByLabelText('Birth rate').fill('');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect
			.element(testPage.getByRole('status').filter({ hasText: 'Rates saved. Birth none, postpartum none.' }))
			.toBeVisible();
		await expect.element(testPage.getByLabelText('Birth rate')).toHaveDisplayValue('');
		expect(puts).toEqual([]);
		// Postpartum had no rate to remove, so nothing is sent for it.
		expect(removals).toEqual(['birth']);
	});

	it("reports the server's refusal in the summary", async () => {
		await setup({ isPutRefused: true });

		await testPage.getByLabelText('Birth rate').fill('1800');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('amountCents must be a positive integer')).toBeVisible();
	});

	it('says the rates could not be loaded, with no form to fill', async () => {
		await setup({ isLoadRefused: true });

		await expect.element(testPage.getByText('could not load rates')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
	});
});

function wayBack() {
	return testPage.getByRole('link', { name: "Wilhelmina-Alexandria's Contract" });
}

function asked(part: string) {
	return apiFetchWithSession.mock.calls.filter(([path]) => String(path).includes(part));
}

describe('the way back to the Contract that has no rate (#3768)', () => {
	it('is offered on arrival, and again after the save, for the Engagement the address names', async () => {
		await setup({ url: fromContract.url });
		await expect
			.element(wayBack())
			.toHaveAttribute('href', `/practices/practice-1/engagements/${engagementId}#contract`);

		await testPage.getByLabelText('Birth rate').fill('1400');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Rates saved. Birth $1,400.00' })).toHaveFocus();
		await userEvent.tab();
		await expect.element(wayBack()).toHaveFocus();
	});

	it('is not drawn when Rates was reached from Settings', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Birth rate')).toBeVisible();
		expect(testPage.getByRole('link').elements()).toHaveLength(0);
		expect(asked('/engagements/')).toHaveLength(0);
	});

	it.each(['', 'engagement-1', '//evil.example', 'https://evil.example', '../../staff', `${engagementId}/../x`, `${engagementId}\n`])(
		'is not drawn, and nothing is asked, for %j',
		async (value) => {
			await setup({ url: `${fixture.url}?engagement=${encodeURIComponent(value)}` });

			await expect.element(testPage.getByLabelText('Birth rate')).toBeVisible();
			expect(testPage.getByRole('link').elements()).toHaveLength(0);
			expect(asked('/engagements/')).toHaveLength(0);
		}
	);

	it.each([
		{ name: 'another Practice’s Engagement', engagement: () => Promise.resolve(jsonResponse({ message: 'not found' }, 404)) },
		{ name: 'a read that never arrived', engagement: () => Promise.reject(new TypeError('Failed to fetch')) }
	])('is not drawn for $name, and the rates still are', async ({ engagement }) => {
		await setup({ url: fromContract.url, engagement });

		await expect.element(testPage.getByLabelText('Birth rate')).toHaveValue(2500);
		expect(asked('/engagements/')).toHaveLength(1);
		expect(testPage.getByRole('link').elements()).toHaveLength(0);
	});
});
