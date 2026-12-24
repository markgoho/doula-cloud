import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { forgetHeldReads } from '#lib/heldReadStore.svelte.js';
import AddVisitDrawer from './AddVisitDrawer.svelte';
import { sentJson } from '#testing/sentRequests.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const clients = {
	items: [
		{
			clientId: 'c1',
			name: 'Millie Boyd',
			openEngagements: [{ engagementId: 'e1', engagementStatus: 'active', kind: 'birth', dueDate: '2027-01-04' }]
		}
	],
	hasMore: false
};

const overlapping = {
	code: 'VISIT_OVERLAP',
	message: 'Priya Raman already has a Visit then',
	overlaps: [{ staffId: 'staff-1', staffName: 'Priya Raman', scheduledAt: '2026-12-21T03:00:00Z', scheduledEndAt: '2026-12-21T11:00:00Z' }]
};
const OVERLAP = 'Overlaps another Visit: Priya Raman, Sun Dec 20, 10:00pm to Mon 6:00am';

async function setup(options: { knownEngagementId?: string; isDayOptional?: boolean; day?: string } = {}) {
	const onAdded = vi.fn();
	await render(AddVisitDrawer, {
		open: true,
		practiceId: 'p1',
		callerStaffId: 'staff-1',
		canName: false,
		timeZone: 'America/New_York',
		now: new Date('2026-12-16T13:00:00Z'),
		day: options.day ?? '',
		knownEngagementId: options.knownEngagementId,
		isDayOptional: options.isDayOptional,
		onAdded
	});
	return { onAdded };
}

const asked = (init: RequestInit | undefined) => (typeof init?.body === 'string' ? (JSON.parse(init.body) as { name: string }).name : '');

const search = (text: string) => page.getByRole('searchbox', { name: 'Find a Client by name' }).fill(text);

async function fillNight() {
	await page.getByLabelText('Day', { exact: true }).fill('2026-12-20');
	await page.getByLabelText('Time', { exact: true }).fill('22:00');
	await page.getByLabelText('End time (optional)').fill('06:00');
}

beforeEach(() => {
	forgetHeldReads();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(jsonResponse(path.includes('/clients') ? clients : { visitId: 'v', notifiedStaffIds: ['staff-9'] }))
	);
});

const many = {
	items: Array.from({ length: 11 }, (_, index) => ({
		clientId: `c${index}`,
		name: `Client Number${index}`,
		openEngagements: [{ engagementId: `e${index}`, engagementStatus: 'active', kind: 'birth' }]
	})),
	hasMore: false
};

describe('AddVisitDrawer', () => {
	it('asks whose care first, then the day and time, and saves', async () => {
		const { onAdded } = await setup();

		await page.getByRole('button', { name: /Millie Boyd/ }).click();
		await page.getByLabelText('Day', { exact: true }).fill('2026-12-20');
		await page.getByLabelText('Time', { exact: true }).fill('10:00');
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() =>
			expect(onAdded).toHaveBeenCalledWith({ scheduledAt: '2026-12-20T15:00:00.000Z', staffId: undefined, emailed: ['staff-9'] })
		);
	});

	it('asks nothing about whose care when the screen already is that care', async () => {
		await setup({ knownEngagementId: 'e1', isDayOptional: true });

		await expect.element(page.getByLabelText('Day', { exact: true })).toBeVisible();
		expect(page.getByRole('button', { name: 'Change whose care' }).elements()).toHaveLength(0);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('adds a Visit with no day where one is optional', async () => {
		const { onAdded } = await setup({ knownEngagementId: 'e1', isDayOptional: true });

		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(onAdded).toHaveBeenCalledWith({ scheduledAt: undefined, staffId: undefined, emailed: ['staff-9'] }));
		expect(sentJson(apiFetchWithSession.mock.calls[0]?.[1])).toEqual({});
	});

	it.each([
		{ given: 'a day with no time', filled: 'Day', value: '2027-03-07', missing: 'Time', refusal: 'Enter the time of the Visit' },
		{ given: 'a time with no day', filled: 'Time', value: '10:00', missing: 'Day', refusal: 'Enter the day of the Visit' }
	])('refuses $given where both may be left empty, under a label that does not say optional', async ({ filled, value, missing, refusal }) => {
		await setup({ knownEngagementId: 'e1', isDayOptional: true });

		await page.getByLabelText(filled, { exact: true }).fill(value);
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(page.getByRole('link', { name: refusal })).toBeVisible();
		await expect.element(page.getByLabelText(missing, { exact: true })).toHaveAttribute('aria-invalid', 'true');
		await expect.element(page.getByLabelText(filled, { exact: true })).toHaveValue(value);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	describe('searching past five', () => {
		it.each([
			['lands', (late: PromiseWithResolvers<Response>) => late.resolve(jsonResponse(many))],
			['fails', (late: PromiseWithResolvers<Response>) => late.reject(new TypeError('late'))]
		])('says when nobody matches, and ignores an older read that %s after it', async (_outcome, settle) => {
			const late = Promise.withResolvers<Response>();
			apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
				const name = asked(init);
				if (name === 'a') return late.promise;
				return Promise.resolve(jsonResponse(name ? { items: [], hasMore: false } : many));
			});
			await setup();

			await expect.element(page.getByRole('searchbox', { name: 'Find a Client by name' })).toBeVisible();
			await search('a');
			await vi.waitFor(() => expect(apiFetchWithSession.mock.calls.some(([, init]) => asked(init) === 'a')).toBe(true), { timeout: 3000 });
			await search('abc');
			await expect.element(page.getByRole('paragraph').getByText('No Clients in care match')).toBeVisible();
			settle(late);
			await expect.element(page.getByRole('paragraph').getByText('No Clients in care match')).toBeVisible();
			expect(page.getByText('Your Clients did not load.').elements()).toHaveLength(0);
		});
	});

	it.each([
		{ count: 5, drawn: 0 },
		{ count: 6, drawn: 1 }
	])('draws five rows at most of $count, with $drawn search field', async ({ count, drawn }) => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ ...many, items: many.items.slice(0, count) }));
		await setup();

		await expect.element(page.getByRole('button', { name: /Client Number0/ })).toBeVisible();
		expect(page.getByRole('button', { name: /Client Number/ }).elements()).toHaveLength(5);
		expect(page.getByRole('searchbox', { name: 'Find a Client by name' }).elements()).toHaveLength(drawn);
		expect(page.getByText('First 5 shown').elements()).toHaveLength(drawn);
	});

	it('keeps the field while a cleared search reads the whole list again, and claims no total for a first page', async () => {
		const full = { ...many, hasMore: true, nextCursor: 'next' };
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			Promise.resolve(jsonResponse(asked(init) ? { items: [full.items[0]], hasMore: false } : full))
		);
		await setup();
		await expect.element(page.getByText('First 5 shown')).toBeVisible();
		await search('number0');
		await expect.element(page.getByRole('status').getByText('1 result')).toBeInTheDocument();

		await page.getByRole('button', { name: 'Clear search' }).click();

		await expect.element(page.getByRole('searchbox', { name: 'Find a Client by name' })).toHaveFocus();
		await expect.element(page.getByRole('status').getByText('5 results shown')).toBeInTheDocument();
	});

	it('draws the Clients it holds at once when opened again, before the read lands', async () => {
		await setup();
		await expect.element(page.getByRole('button', { name: /Millie Boyd/ })).toBeVisible();
		cleanup();
		apiFetchWithSession.mockReturnValue(Promise.withResolvers<Response>().promise);

		await setup();

		await expect.element(page.getByRole('button', { name: /Millie Boyd/ })).toBeVisible();
	});

	it('says a search did not load, and announces no count for it', async () => {
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
			asked(init) ? Promise.reject(new TypeError('offline')) : Promise.resolve(jsonResponse(many))
		);
		await setup();
		await search('number0');

		await expect.element(page.getByText('Your Clients did not load.')).toBeVisible();
		await expect.element(page.getByRole('status').filter({ hasText: /result/ })).not.toBeInTheDocument();
	});

	it('says so when no Client has care under way', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ items: [], hasMore: false }));
		await setup();

		await expect.element(page.getByText('No Clients in care')).toBeVisible();
	});

	it('still asks the day and time when who can be named could not be read', async () => {
		apiFetchWithSession.mockResolvedValue(new Response('{}', { status: 500 }));
		await render(AddVisitDrawer, {
			open: true,
			practiceId: 'p1',
			callerStaffId: 'staff-1',
			canName: true,
			timeZone: 'America/New_York',
			now: new Date('2026-12-16T13:00:00Z'),
			day: '',
			knownEngagementId: 'e1',
			onAdded: vi.fn()
		});

		await expect.element(page.getByLabelText('Day', { exact: true })).toBeVisible();
	});

	it('asks for a day where one is required', async () => {
		await setup({ knownEngagementId: 'e1' });

		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the day of the Visit' })).toBeVisible();
	});

	it('adds a Visit that ends the next morning, and says the day it ends (#3935)', async () => {
		await setup({ knownEngagementId: 'e1' });

		await fillNight();
		await expect.element(page.getByText('Sunday, December 20 to Monday')).toBeVisible();
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		expect(sentJson(apiFetchWithSession.mock.calls[0]?.[1])).toEqual({
			scheduledAt: '2026-12-21T03:00:00.000Z',
			scheduledEndAt: '2026-12-21T11:00:00.000Z'
		});
	});

	it('asks for the day and the time of a Visit given only an end', async () => {
		await setup({ knownEngagementId: 'e1', isDayOptional: true });

		await page.getByLabelText('End time (optional)').fill('06:00');
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the day of the Visit' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Enter the time of the Visit' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('names the Doula whose Visits overlap before saving, and adds it anyway', async () => {
		const { onAdded } = await setup({ knownEngagementId: 'e1' });
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(overlapping, 409));

		await fillNight();
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(page.getByText(OVERLAP)).toHaveFocus();
		expect(onAdded).not.toHaveBeenCalled();
		await page.getByRole('button', { name: 'Add anyway' }).click();

		await vi.waitFor(() => expect(onAdded).toHaveBeenCalled());
		expect(sentJson(apiFetchWithSession.mock.calls[0]?.[1])).not.toHaveProperty('allowOverlap');
		expect(sentJson(apiFetchWithSession.mock.calls[1]?.[1])).toMatchObject({ allowOverlap: true });
	});

	it('asks afresh once the plan it warned about has changed', async () => {
		await setup({ knownEngagementId: 'e1' });
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(overlapping, 409));
		await fillNight();
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();
		await expect.element(page.getByRole('button', { name: 'Add anyway' })).toBeVisible();

		await page.getByLabelText('Day', { exact: true }).fill('2026-12-21');

		await expect.element(page.getByRole('button', { name: 'Add a Visit', exact: true })).toBeVisible();
		expect(page.getByText(OVERLAP).elements()).toHaveLength(0);
		await page.getByRole('button', { name: 'Add a Visit', exact: true }).click();
		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(2));
		expect(sentJson(apiFetchWithSession.mock.calls[1]?.[1])).not.toHaveProperty('allowOverlap');
	});
});

const doula = (staffId: string, name: string, isNameable = true) => ({
	staffId,
	name,
	employmentType: isNameable ? 'employee' : 'contractor',
	nameable: isNameable,
	reason: isNameable ? undefined : 'contractor_without_accepted_offer'
});
const fourteen = Array.from({ length: 14 }, (_, index) => doula(`staff-${index + 1}`, `Doula Number${index + 1}`, index !== 1));

async function setupNaming({ items = fourteen, callerStaffId = 'staff-1' } = {}) {
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(jsonResponse(path.includes('/visit-assignees') ? { items } : { visitId: 'v', notifiedStaffIds: [] }))
	);
	const onAdded = vi.fn();
	await render(AddVisitDrawer, {
		open: true,
		practiceId: 'p1',
		callerStaffId,
		canName: true,
		timeZone: 'America/New_York',
		now: new Date('2026-12-16T13:00:00Z'),
		day: '',
		knownEngagementId: 'e1',
		onAdded
	});
	return { onAdded };
}

const rows = () => page.getByRole('list', { name: 'Doulas' }).getByRole('button');
const change = () => page.getByRole('button', { name: 'Change Doula' });

describe('AddVisitDrawer, with several Doulas', () => {
	it('says the Doula as a fact, and lists five to pick from in place of the day and time', async () => {
		await setupNaming();
		await expect.element(page.getByText('Doula Number1 (you)')).toBeVisible();

		await change().click();

		await expect.element(page.getByRole('searchbox', { name: 'Find a Doula by name' })).toHaveFocus();
		await expect.element(rows().first()).toBeVisible();
		expect(rows().elements()).toHaveLength(5);
		await expect.element(page.getByText('First 5 shown')).toBeVisible();
		await expect.element(rows().nth(1)).toHaveTextContent('Cannot be named yet: no accepted Offer');
		await expect.element(page.getByLabelText('Day', { exact: true })).not.toBeVisible();
	});

	it('keeps what was typed once a Doula is picked or the list is left, with focus on Change', async () => {
		const { onAdded } = await setupNaming();
		await fillNight();

		await change().click();
		await page.getByRole('searchbox', { name: 'Find a Doula by name' }).fill('number14');
		await rows().click();

		await expect.element(change()).toHaveFocus();
		await expect.element(page.getByText('Doula Number14')).toBeVisible();
		await change().click();
		await page.getByRole('button', { name: 'Back' }).click();
		await expect.element(change()).toHaveFocus();
		await expect.element(page.getByLabelText('Time', { exact: true })).toHaveValue('22:00');
		await page.getByRole('button', { name: 'Add a Visit' }).click();
		await vi.waitFor(() => expect(onAdded).toHaveBeenCalledWith(expect.objectContaining({ staffId: 'staff-14' })));
	});

	it('says when no Doula matches the name typed', async () => {
		await setupNaming();
		await change().click();

		await page.getByRole('searchbox', { name: 'Find a Doula by name' }).fill('zzz');

		await expect.element(page.getByRole('paragraph').getByText('No Doulas match')).toBeVisible();
	});

	it('asks for a choice where none stands, and leads the error to it', async () => {
		await setupNaming({ items: fourteen.slice(0, 3), callerStaffId: 'staff-99' });
		await fillNight();

		await page.getByRole('button', { name: 'Add a Visit' }).click();
		await page.getByRole('link', { name: 'Select who this Visit is for' }).click();

		const choose = page.getByRole('button', { name: 'Choose a Doula' });
		await expect.element(choose).toHaveFocus();
		await expect.element(choose).toHaveAccessibleDescription('Select who this Visit is for');
		await choose.click();
		await expect.element(rows().first()).toHaveFocus();
		expect(page.getByRole('searchbox').elements()).toHaveLength(0);
	});

	it('says there are none on a Practice with no Doulas', async () => {
		await setupNaming({ items: [] });

		await page.getByRole('button', { name: 'Choose a Doula' }).click();

		await expect.element(page.getByText('No Doulas')).toBeVisible();
	});
});
