import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { noteWrite } from '#lib/heldReads.svelte.js';
import type { EngagementHours } from '#lib/hours.js';
import { forgetUnsentWrites, unsentState, type UnsentWrite } from '#lib/unsentWrites.svelte.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { pageState } from '#testing/routePage.js';
import { sent } from '#testing/sectionCalls.js';
import { sectionFacts } from '#testing/sectionFacts.js';
import { loadFailure } from '#testing/sectionPane.js';
import HoursPane from './HoursPane.svelte';
import { HoursSection } from './hoursSection.svelte.js';
import { detail, hours, hoursAtCareEnd } from './page.fixture.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

Object.assign(pageState, { params: { practiceId: 'practice-1', engagementId: 'engagement-1' } });

if (!customElements.get('center-l')) registerLayoutPrimitives();

interface SetupOptions {
	stored?: EngagementHours;
	hasHours?: boolean;
	isClientErased?: boolean;
	answer?: (path: string, init?: RequestInit) => Response | undefined;
	isLoaded?: boolean;
}

async function setup({ stored = hours, hasHours = true, isClientErased = false, answer, isLoaded = true }: SetupOptions = {}) {
	const now = { stored };
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
		Promise.resolve(answer?.(path, init) ?? jsonResponse(path.endsWith('/hours') ? now.stored : {}))
	);
	const { facts, changed } = sectionFacts({ ...detail, hasHours });
	const section = new HoursSection({ facts, reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' }) });
	await page.viewport(1280, 900);
	await render(HoursPane, { section, timeZone: 'America/New_York', isClientErased, loadFailure });
	if (isLoaded) await section.load();
	return { section, facts, changed, now };
}

const button = (name: string | RegExp) => page.getByRole('button', { name });
const field = () => page.getByRole('group', { name: 'How long it lasted' }).first().getByLabelText('Hours');

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite('/api/practices/practice-1/between-cases');
});

describe('the Hours pane', () => {
	it('says hours left and over, by Doula and by Visit', async () => {
		const { section } = await setup();

		await expect.element(page.getByText('9.5 hours left')).toBeVisible();
		await expect.element(page.getByText('2 hours over')).toBeVisible();
		await expect.element(page.getByText('35 hours 50 minutes')).toBeVisible();
		await expect.element(page.getByText('26 hours overnight')).toBeVisible();
		expect(section.line).toEqual({ words: '2 Visits with no length', tone: 'warning' });
	});

	it('records a missing length in place, reads the hours again and says so', async () => {
		const { changed, now } = await setup();
		now.stored = { ...hours, missing: hours.missing.slice(1) };

		await field().fill('8');
		await button(/^Save the length, Tue Mar 9/).first().click();

		await expect.element(page.getByRole('status').filter({ hasText: 'Length saved: 8 hours' })).toBeVisible();
		expect(sent()).toContainEqual(['PATCH', '/api/practices/practice-1/engagements/engagement-1/visits/visit-5/timing', { durationMinutes: 480, was: {} }]);
		expect(changed).toHaveBeenCalledWith('visitHoursChanged');
		expect(page.getByText('No length recorded').elements()).toHaveLength(1);
	});

	describe('on a slow connection (#4763)', () => {
		const eight: UnsentWrite = {
			practiceId: 'practice-1',
			engagementId: 'engagement-1',
			id: 'write:1',
			kind: 'timing',
			visitId: 'visit-5',
			path: '',
			method: 'PATCH',
			body: JSON.stringify({ durationMinutes: 480 }),
			at: '2027-03-10T12:00:00Z'
		};

		async function keepEight() {
			const arranged = await setup({
				answer: (_path, init) => {
					if (init?.method !== 'PATCH') return;
					unsentState.kept += 1;
					unsentState.writes = [eight];
					return jsonResponse({});
				}
			});
			await field().fill('8');
			await button(/^Save the length, Tue Mar 9/).first().click();
			await expect.element(page.getByText('Kept on this device, not sent yet')).toBeVisible();
			return arranged;
		}

		afterEach(forgetUnsentWrites);

		it('shows the length as not sent, and the hours left as they were, until it is', async () => {
			const { changed } = await keepEight();

			await expect.element(page.getByText('Not sent yet', { exact: true })).toBeVisible();
			await expect.element(page.getByText('8 hours', { exact: true })).toBeVisible();
			await expect.element(page.getByText('9.5 hours left')).toBeVisible();
			expect(changed).not.toHaveBeenCalled();

			unsentState.writes = [{ ...eight, sent: { turn: 1, answer: {} } }];

			await expect.element(page.getByText('Length saved: 8 hours')).toBeVisible();
			await expect.element(page.getByText('Length saved', { exact: true })).toBeVisible();
		});

		it('says nothing over what was said since', async () => {
			await keepEight();
			await button(/^More acts/).first().click();
			await button(/^Count as/).first().click();
			await expect.element(page.getByText(/: (Daytime|Overnight)$/)).toBeVisible();

			unsentState.writes = [{ ...eight, sent: { turn: 1, answer: {} } }];

			await expect.element(page.getByText('Length saved', { exact: true })).toBeVisible();
			expect(page.getByText('Length saved: 8 hours').elements()).toHaveLength(0);
		});

		it('gives the length back with why it was refused', async () => {
			await keepEight();

			unsentState.writes = [{ ...eight, problem: { kind: 'refused', words: 'That is too long.', canAllow: false } }];

			await expect.element(page.getByText('That is too long.')).toBeVisible();
			await expect.element(field()).toHaveValue('8');
			expect(unsentState.writes).toEqual([]);
		});

		it('leads to the choice where somebody else changed it', async () => {
			await keepEight();

			unsentState.writes = [{ ...eight, problem: { kind: 'changed', now: { durationMinutes: 420 } } }];

			await expect.element(page.getByRole('link', { name: 'Choose what to do' })).toHaveAttribute('href', '/practices/practice-1/not-sent');
		});
	});

	it('refuses a length that cannot be read, with focus on the field', async () => {
		await setup();

		await field().fill('2.1');
		await button(/^Save the length/).first().click();

		await expect.element(page.getByText('Enter how long it lasted in hours and minutes, up to 72 hours')).toBeVisible();
		await expect.element(field()).toHaveFocus();
		expect(sent().filter(([method]) => method === 'PATCH')).toHaveLength(0);
	});

	it('counts a Visit as the other kind, both ways', async () => {
		await setup();

		await button(/^More acts, Anne-Marie Ochieng-Whitfield, Thu Mar 18/).click();
		await button('Count as daytime').click();
		await expect.element(page.getByText('Thu Mar 18, 2027, 10:00pm: Daytime')).toBeVisible();
		expect(sent()).toContainEqual(['PUT', '/api/practices/practice-1/engagements/engagement-1/visits/visit-8/hours-kind', { kind: 'daytime' }]);

		await button('More acts, Bo Ng, no date').click();
		await button('Count as overnight').click();
		await expect.element(page.getByText('No date: Overnight')).toBeVisible();
	});

	it.each([
		['the service\'s own words', () => jsonResponse('Choose Daytime or Overnight', 400), 'Choose Daytime or Overnight'],
		[
			'a failure with no words',
			() => {
				// eslint-disable-next-line unicorn/error-message -- an error with no message is the case
				throw new Error();
			},
			'There is a problem with the service. Try again in a few minutes.'
		]
	])('says a refused kind in %s', async (_name, refuse, words) => {
		await setup({ answer: (path) => (path.endsWith('/hours-kind') ? refuse() : undefined) });

		await button('More acts, Bo Ng, no date').click();
		await button('Count as overnight').click();

		await expect.element(page.getByRole('alert')).toHaveTextContent(words);
	});

	it('offers no kind where there is one rate', async () => {
		await setup({ stored: { ...hours, balances: [{ ...hours.balances[0]!, kind: 'any' }], tellsOvernight: false, included: true } });

		await expect.element(page.getByText('20 hours included')).toBeVisible();
		expect(button(/^More acts/).elements()).toHaveLength(0);
	});

	it('offers no act once the Client is erased', async () => {
		await setup({ isClientErased: true });

		await expect.element(page.getByText('No length recorded').first()).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('says what is unused once care has ended, what it is worth and that nothing was refunded', async () => {
		await setup({ stored: hoursAtCareEnd });

		await expect.element(page.getByText('Daytime: 4.5 hours unused of 30 hours')).toBeVisible();
		await expect.element(page.getByText('Worth $202.50')).toBeVisible();
		await expect.element(page.getByRole('link', { name: /Paid \$2,670.00/ })).toHaveAttribute('href', '#invoices');
		await expect.element(page.getByText('No Refund')).toBeVisible();
	});

	it('says a Refund already made, and no worth for hours included with a birth', async () => {
		await setup({ stored: { ...hoursAtCareEnd, money: { paidCents: 267_000, refundedCents: 20_250 } } });

		await expect.element(page.getByText('Refunded $202.50')).toBeVisible();
		expect(page.getByText(/^Worth/).elements()).toHaveLength(0);
	});

	it('draws no money the service did not send', async () => {
		await setup({ stored: { ...hoursAtCareEnd, money: undefined } });

		await expect.element(page.getByText('Daytime: 4.5 hours unused of 30 hours')).toBeVisible();
		expect(page.getByText(/\$|Refund/).elements()).toHaveLength(0);
	});

	it('says there are none once the Contract is voided', async () => {
		await setup({ stored: { ...hours, balances: [], doulas: [], visits: [], missing: [] } });

		await expect.element(page.getByText('No hours yet.')).toBeVisible();
	});
});

describe('the Hours read', () => {
	it('asks for nothing where the Contract holds no hours', async () => {
		const { section } = await setup({ hasHours: false });

		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(section.line).toEqual({ pending: true });
		await expect.element(page.getByRole('status', { name: 'Loading the Hours' })).toBeVisible();
	});

	it('says a first read that failed and reads again on request', async () => {
		let isDown = true;
		const { section } = await setup({ answer: () => (isDown ? jsonResponse('down', 500) : undefined) });
		expect(section.line).toMatchObject({ words: "Couldn't be read" });
		isDown = false;

		await button("Couldn't load the Hours").click();

		await expect.element(page.getByText('9.5 hours left')).toBeVisible();
	});

	it('keeps the hours, marked out of date and with no act, when a later read fails', async () => {
		let isDown = false;
		const { facts } = await setup({ answer: () => (isDown ? jsonResponse('down', 500) : undefined) });
		isDown = true;

		await facts.changed('visitHoursChanged');

		await expect.element(page.getByText("The Hours may be out of date. They couldn't be refreshed.")).toBeVisible();
		await expect.element(page.getByText('9.5 hours left')).toBeVisible();
		expect(button(/^(Save|More acts)/).elements()).toHaveLength(0);
	});
});
