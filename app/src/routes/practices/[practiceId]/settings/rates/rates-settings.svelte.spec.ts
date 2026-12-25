/*
 * #2030: Rates is a form. Enter saves, a refused value is said in the
 * error summary and beside its box, and a save fills the boxes again
 * from the server. #2080: an emptied box
 * over a stored rate removes it.
 */
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page as testPage, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import type { PostpartumHoursCard, Rate, RatesResponse } from '#lib/rates.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asContractor, engagementId, fixture, fromContract, rates } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

interface SetupOptions {
	isLoadRefused?: boolean;
	isPutRefused?: boolean;
	hoursRefusal?: Record<string, string>;
	card?: RatesResponse;
	url?: string;
	engagement?: () => Promise<Response>;
}

/** A rate card the PUTs and DELETEs write into, so the read after a save
 * answers with what was stored, as the BFF does. */
async function setup({
	isLoadRefused = false,
	isPutRefused = false,
	hoursRefusal,
	card = rates,
	url = fixture.url,
	engagement = () => Promise.resolve(fromContract.respond!(`/engagements/${engagementId}`))
}: SetupOptions = {}) {
	Object.assign(pageState, toPageState({ ...fixture, url }));
	const stored: Rate[] = card.rates.map((rate) => ({ ...rate }));
	let hours: PostpartumHoursCard = { ...card.postpartumHours };
	const hourPuts: PostpartumHoursCard[] = [];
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
			if (path.endsWith('/postpartum-hours')) {
				if (hoursRefusal) return Promise.resolve(jsonResponse({ code: 'INVALID_ARGUMENT', message: 'refused', details: hoursRefusal }, 400));
				hours = JSON.parse(bodyText(init)) as PostpartumHoursCard;
				hourPuts.push(hours);
				return Promise.resolve(jsonResponse(hours));
			}
			const kind = path.split('/').at(-1)!;
			const { amountCents } = JSON.parse(bodyText(init)) as { amountCents: number };
			puts.push({ kind, amountCents });
			stored.find((rate) => rate.kind === kind)!.amountCents = amountCents;
			return Promise.resolve(jsonResponse({ kind, amountCents }));
		}
		if (isLoadRefused) return Promise.resolve(jsonResponse({ message: 'could not load rates' }, 500));
		return Promise.resolve(jsonResponse({ rates: stored, postpartumHours: hours }));
	});
	await render(Page, {});
	return { puts, removals, hourPuts };
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('Rates settings screen (#2030)', () => {
	it('asks a Practice that only does births for one rate, with nothing about hourly rates (#4282)', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Birth rate')).toHaveValue('2500.00');
		await expect.element(field('Birth rate, in dollars')).toBeVisible();
		expect(testPage.getByText('In dollars').elements()).toHaveLength(0);
		await expect.element(ways('One price')).not.toBeChecked();
		await expect.element(ways('By the hour')).not.toBeChecked();
		expect(testPage.getByRole('textbox').elements()).toHaveLength(1);
		expect(testPage.getByRole('spinbutton').elements()).toHaveLength(1);
		expect(testPage.getByText(/daytime|overnight/i).elements()).toHaveLength(0);
	});

	it('saves on Enter, and says so without saying the rates again', async () => {
		const { puts } = await setup();

		await testPage.getByLabelText('Birth rate').fill('1800');
		testPage.getByLabelText('Birth rate').element().closest('form')!.requestSubmit();

		await expect
			.element(testPage.getByRole('status').filter({ hasText: 'Rates saved' }))
			.toBeVisible();
		expect(testPage.getByText(/\$1,800/).elements()).toHaveLength(0);
		await expect.element(field('Birth rate, in dollars')).toHaveValue('1800.00');
		expect(puts).toEqual([{ kind: 'birth', amountCents: 180_000 }]);
	});

	it('refuses a value that is not a rate in the summary and beside its box, and sends nothing', async () => {
		const { puts } = await setup();

		await ways('One price').click();
		await testPage.getByLabelText('Postpartum price').fill('0');
		await testPage.getByRole('button', { name: 'Save' }).click();

		const message = 'Enter a postpartum price greater than $0';
		await expect.element(testPage.getByRole('link', { name: message })).toHaveAttribute('href', '#rate-postpartum');
		await expect.element(testPage.getByRole('link', { name: message })).toBeVisible();
		expect(puts).toEqual([]);
		expect(document.title).toMatch(/^Error: /);
	});

	it('removes a stored rate whose box was emptied, and leaves the box empty (#2080)', async () => {
		const { puts, removals } = await setup();

		await testPage.getByLabelText('Birth rate').fill('');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect
			.element(testPage.getByRole('status').filter({ hasText: 'Rates saved' }))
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

		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Save' }).query()).toBeNull();
	});
});

const field = (name: string) => testPage.getByLabelText(name, { exact: true });
const saved = (words: string) => testPage.getByRole('status').filter({ hasText: words });

describe('postpartum hours on the rate card (#4282)', () => {
	const everyWay: RatesResponse = {
		rates: [
			{ kind: 'birth', amountCents: 250_000 },
			{ kind: 'postpartum', amountCents: 180_000 }
		],
		postpartumHours: { includedMinutes: 720, hourlyCents: 4500, overnightHourlyCents: 5500 }
	};
	const INCLUDED = 'Postpartum hours included with a birth (optional)';
	const OVERNIGHT = 'Overnight rate, per hour (optional)';

	it('takes hours with a birth, and postpartum care sold both ways', async () => {
		const { puts, hourPuts } = await setup();

		await field(INCLUDED).fill('12');
		await ways('One price').click();
		await ways('By the hour').click();
		await field('Postpartum price, in dollars').fill('1800');
		await field('Hourly rate, in dollars').fill('45');
		await field(`${OVERNIGHT}, in dollars`).fill('55');
		await expect.element(field('Daytime rate, per hour, in dollars')).toHaveValue('45');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect
			.element(saved('Rates saved'))
			.toBeVisible();
		expect(puts).toContainEqual({ kind: 'postpartum', amountCents: 180_000 });
		expect(hourPuts).toEqual([everyWay.postpartumHours]);
	});

	it('opens on what is stored, and a way that is unticked is no longer sold', async () => {
		const { removals, hourPuts } = await setup({ card: everyWay });

		await expect.element(field(INCLUDED)).toHaveValue(12);
		await expect.element(field(`${OVERNIGHT}, in dollars`)).toHaveValue('55.00');
		await ways('One price').click();
		await ways('By the hour').click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(saved('Rates saved')).toBeVisible();
		expect(removals).toEqual(['postpartum']);
		expect(hourPuts).toEqual([{ includedMinutes: 720 }]);
	});

	it('names every box it refuses, and sends nothing', async () => {
		const { puts, hourPuts } = await setup();

		await field('Birth rate, in dollars').fill('0');
		await field(INCLUDED).fill('12.1');
		await ways('By the hour').click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		for (const [name, id] of [
			['Enter a birth rate greater than $0, or leave it empty', 'rate-birth'],
			['Enter the postpartum hours included with a birth, to the nearest quarter of an hour', 'rate-included-hours'],
			['Enter an hourly rate of $1 or more', 'rate-hourly']
		] as const) {
			await expect.element(testPage.getByRole('link', { name })).toHaveAttribute('href', `#${id}`);
		}

		await field(`${OVERNIGHT}, in dollars`).fill('0.5');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Enter a daytime rate of $1 or more' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Enter an overnight rate of $1 or more, or leave it empty' })).toBeVisible();
		expect([...puts, ...hourPuts]).toEqual([]);
	});

	it("puts the server's refusal of the hours beside its box", async () => {
		await setup({ hoursRefusal: { includedMinutes: 'Enter fewer hours' } });

		await field(INCLUDED).fill('12');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Enter fewer hours' })).toHaveAttribute('href', '#rate-included-hours');
	});
});

function ways(name: string) {
	return testPage.getByRole('group', { name: 'Postpartum care on its own (optional)' }).getByRole('checkbox', { name });
}

function wayBack() {
	return testPage.getByRole('link', { name: "Wilhelmina-Alexandria's Contract" });
}

async function expectNoWayBack({ reads }: { reads: number }) {
	await expect.element(testPage.getByLabelText('Birth rate')).toHaveValue('2500.00');
	expect(testPage.getByRole('link').elements()).toHaveLength(0);
	expect(apiFetchWithSession.mock.calls.filter(([path]) => String(path).includes('/engagements/'))).toHaveLength(reads);
}

describe('the way back to the Contract that has no rate (#3768)', () => {
	it('is offered on arrival, and again after the save, for the Engagement the address names', async () => {
		await setup({ url: fromContract.url });
		await expect
			.element(wayBack())
			.toHaveAttribute('href', `/practices/practice-1/engagements/${engagementId}#contract`);

		await testPage.getByLabelText('Birth rate').fill('1400');
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Rates saved' })).toHaveFocus();
		await userEvent.tab();
		await expect.element(wayBack()).toHaveFocus();
	});

	it('is not drawn when Rates was reached from Settings', async () => {
		await setup();

		await expectNoWayBack({ reads: 0 });
	});

	it.each(['', 'engagement-1', '//evil.example', 'https://evil.example', '../../staff', `${engagementId}/../x`, `${engagementId}\n`])(
		'is not drawn, and nothing is asked, for %j',
		async (value) => {
			await setup({ url: `${fixture.url}?engagement=${encodeURIComponent(value)}` });

			await expectNoWayBack({ reads: 0 });
		}
	);

	it.each([
		{ name: 'another Practice’s Engagement', engagement: () => Promise.resolve(jsonResponse({ message: 'not found' }, 404)) },
		{ name: 'a read that never arrived', engagement: () => Promise.reject(new TypeError('Failed to fetch')) }
	])('is not drawn for $name, and the rates still are', async ({ engagement }) => {
		await setup({ url: fromContract.url, engagement });

		await expectNoWayBack({ reads: 1 });
	});
});

describe('Rates settings screen, as a contractor (#4389)', () => {
	it('says the Practice sets the rates, and reads none', async () => {
		Object.assign(pageState, toPageState({ ...fixture, pageData: asContractor.pageData }));

		await render(Page, {});

		await expect.element(testPage.getByText('does not show them to contractors')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
