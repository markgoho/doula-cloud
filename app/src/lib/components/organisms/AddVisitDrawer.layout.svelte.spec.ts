import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { forgetHeldReads } from '#lib/heldReadStore.svelte.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import AddVisitDrawer from './AddVisitDrawer.svelte';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const clients = {
	items: [{ clientId: 'c1', name: 'Millie Boyd', openEngagements: [{ engagementId: 'e1', engagementStatus: 'active', kind: 'birth', dueDate: '2027-01-04' }] }],
	hasMore: false
};

const day = () => page.getByLabelText('Day', { exact: true });
const line = () => page.getByRole('dialog', { name: 'Add a Visit' }).getByRole('status');

async function setup({ width, isOnCare }: { width: number; isOnCare: boolean }) {
	await page.viewport(width, 800);
	await render(AddVisitDrawer, {
		open: true,
		practiceId: 'p1',
		callerStaffId: 'staff-1',
		canName: false,
		doesCallerJoin: false,
		knownDoulaIds: [],
		timeZone: 'America/New_York',
		now: new Date('2026-12-16T13:00:00Z'),
		zoneHint: 'Eastern Time',
		day: '',
		knownEngagementId: isOnCare ? 'e1' : undefined,
		isDayOptional: isOnCare,
		onAdded: vi.fn()
	});
	if (!isOnCare) await page.getByRole('button', { name: /Millie Boyd/ }).click();
	await expect.element(day()).toBeVisible();
	await document.fonts.ready;
	const dialog = page.getByRole('dialog', { name: 'Add a Visit' }).element();
	await Promise.all(dialog.getAnimations().map((animation) => animation.finished));
}

function places() {
	const controls = [day(), page.getByLabelText('Time', { exact: true }), page.getByRole('button', { name: 'Add a Visit', exact: true }), page.getByRole('button', { name: 'Cancel' })];
	return controls.flatMap((control) => {
		const { left, top, width, height } = control.element().getBoundingClientRect();
		return [left, top, width, height];
	});
}

beforeEach(() => {
	forgetHeldReads();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse(clients)));
});

describe('typing a day in Add a Visit', () => {
	it.each([
		{ screen: 'the Schedule', isOnCare: false, width: 320 },
		{ screen: 'the Schedule', isOnCare: false, width: 1280 },
		{ screen: 'a piece of care', isOnCare: true, width: 320 },
		{ screen: 'a piece of care', isOnCare: true, width: 1280 }
	])('moves no field and no button on $screen at $width px', async ({ isOnCare, width }) => {
		await setup({ width, isOnCare });
		const before = places();

		await day().fill('2027-09-22');

		await expect.element(page.getByText('Wednesday, September 22')).toBeVisible();
		const shifts = places().map((place, index) => Math.abs(place - defined(before[index])));
		expect(Math.max(...shifts)).toBeLessThan(0.5);
	});

	it('says the day in a status that was there before it, once the year is whole, and leaves focus in Day', async () => {
		await setup({ width: 1280, isOnCare: true });
		const status = line().element();
		expect(status.textContent).toBe('');
		const said: string[] = [];
		new MutationObserver(() => {
			said.push(status.textContent);
		}).observe(status, { childList: true, characterData: true, subtree: true });

		await day().click({ position: { x: 16, y: 20 } });
		await userEvent.keyboard('03072027');

		await expect.element(line()).toHaveTextContent('Sunday, March 7');
		expect(line().element()).toBe(status);
		expect(new Set(said)).toEqual(new Set(['Sunday, March 7']));
		await expect.element(day()).toHaveFocus();
	});
});
