import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { forgetHeldReads } from '#lib/heldReadStore.svelte.js';
import AddVisitDrawer from './AddVisitDrawer.svelte';

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession, apiBaseURL: () => '' }));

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

const asked = (init: RequestInit | undefined) => (init?.body ? (JSON.parse(init.body as string) as { name: string }).name : '');

const search = (text: string) => page.getByRole('searchbox', { name: 'Client' }).fill(text);

beforeEach(() => {
	forgetHeldReads();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(jsonResponse(path.includes('/clients') ? clients : { visitId: 'v', notifiedStaffIds: ['staff-9'] }))
	);
});

describe('AddVisitDrawer', () => {
	it('asks whose care first, then the day and time, and saves', async () => {
		const { onAdded } = await setup();

		await page.getByRole('button', { name: /Millie Boyd/ }).click();
		await page.getByLabelText('Day', { exact: true }).fill('2026-12-20');
		await page.getByLabelText('Time', { exact: true }).fill('10:00');
		await page.getByRole('button', { name: 'Save Visit' }).click();

		await vi.waitFor(() =>
			expect(onAdded).toHaveBeenCalledWith({ scheduledAt: '2026-12-20T15:00:00.000Z', staffId: undefined, emailed: ['staff-9'] })
		);
	});

	it('asks nothing about whose care when the screen already is that care', async () => {
		await setup({ knownEngagementId: 'e1', isDayOptional: true });

		await expect.element(page.getByLabelText('Day (optional)')).toBeVisible();
		expect(page.getByRole('button', { name: 'Change whose care' }).elements()).toHaveLength(0);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('adds a Visit with no day where one is optional', async () => {
		const { onAdded } = await setup({ knownEngagementId: 'e1', isDayOptional: true });

		await page.getByRole('button', { name: 'Save Visit' }).click();

		await vi.waitFor(() => expect(onAdded).toHaveBeenCalledWith({ scheduledAt: undefined, staffId: undefined, emailed: ['staff-9'] }));
		expect(JSON.parse(apiFetchWithSession.mock.calls[0]![1].body)).toEqual({});
	});

	describe('searching past ten', () => {
		const many = {
			items: Array.from({ length: 11 }, (_, index) => ({
				clientId: `c${index}`,
				name: `Client Number${index}`,
				openEngagements: [{ engagementId: `e${index}`, engagementStatus: 'active', kind: 'birth' }]
			})),
			hasMore: false
		};

		it('says when nobody matches, and ignores a read that lands after a newer one', async () => {
			const late = Promise.withResolvers<Response>();
			apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
				const name = asked(init);
				if (name === 'a') return late.promise;
				return Promise.resolve(jsonResponse(name ? { items: [], hasMore: false } : many));
			});
			await setup();

			await expect.element(page.getByRole('searchbox', { name: 'Client' })).toBeVisible();
			await search('a');
			await vi.waitFor(() => expect(apiFetchWithSession.mock.calls.some(([, init]) => asked(init) === 'a')).toBe(true), { timeout: 3000 });
			await search('abc');
			await expect.element(page.getByText('No Clients in care match')).toBeVisible();
			late.resolve(jsonResponse(many));
			await expect.element(page.getByText('No Clients in care match')).toBeVisible();
		});

		it('ignores a read that fails after a newer one landed', async () => {
			const late = Promise.withResolvers<Response>();
			apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
				const name = asked(init);
				if (name === 'a') return late.promise;
				return Promise.resolve(jsonResponse(name ? { items: [], hasMore: false } : many));
			});
			await setup();

			await expect.element(page.getByRole('searchbox', { name: 'Client' })).toBeVisible();
			await search('a');
			await vi.waitFor(() => expect(apiFetchWithSession.mock.calls.some(([, init]) => asked(init) === 'a')).toBe(true), { timeout: 3000 });
			await search('abc');
			await expect.element(page.getByText('No Clients in care match')).toBeVisible();
			late.reject(new TypeError('late'));
			await expect.element(page.getByText('No Clients in care match')).toBeVisible();
			expect(page.getByText('Your Clients did not load.').elements()).toHaveLength(0);
		});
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

		await page.getByRole('button', { name: 'Save Visit' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the day of the Visit' })).toBeVisible();
	});
});
