/*
 * The Doulas who could take a birth's days on the Overview (ADR-0077): a few
 * rows with the act, and the rest in the drawer.
 */
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import type { AvailableDoula } from '#lib/availableDoulas.js';
import CoverRows from './CoverRows.svelte';

if (!customElements.get('center-l')) registerLayoutPrimitives();

const available = vi.hoisted(() => ({ load: vi.fn(), put: vi.fn() }));
const onCall = vi.hoisted(() => ({ saveGap: vi.fn() }));
vi.mock('#lib/api.js', () => ({ apiFetchWithSession: vi.fn() }));
vi.mock('#lib/availableDoulas.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/availableDoulas.js')>()),
	loadAvailableDoulas: available.load,
	putOnCall: available.put
}));
vi.mock('#lib/onCall.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/onCall.js')>()),
	saveGap: onCall.saveGap
}));

const doula = (name: string, extra: Partial<AvailableDoula> = {}): AvailableDoula => ({
	staffId: `id-${name}`,
	name,
	why: 'Free that day',
	isContractor: false,
	...extra
});

const gap = {
	id: 'gap-1',
	engagementId: 'engagement-1',
	staffId: 'staff-out',
	staffName: 'Priya Raman',
	startsAt: '2026-12-16T05:00:00Z',
	endsAt: '2026-12-16T16:00:00Z'
};

async function setup({ doulas = [doula('Aditi Sundaram')], gaps = [] as (typeof gap)[], onBirth = [] as { staffId: string; name: string }[] } = {}) {
	available.load.mockResolvedValue(doulas);
	available.put.mockResolvedValue(undefined);
	onCall.saveGap.mockResolvedValue(undefined);
	const onDone = vi.fn();
	await render(CoverRows, {
		practiceId: 'practice-1',
		timeZone: 'America/New_York',
		engagementId: 'engagement-1',
		clientName: 'Millie Boyd',
		dueDate: '2027-01-05',
		start: '2026-12-16',
		end: '2026-12-16',
		gapIds: gaps.map((each) => each.id),
		gaps,
		onBirth,
		description: '37 weeks, due Jan 5',
		onDone
	});
	return { onDone };
}

beforeEach(() => {
	vi.clearAllMocks();
});

describe('CoverRows.svelte', () => {
	it('puts an employee on call and says who', async () => {
		const { onDone } = await setup();

		await page.getByRole('button', { name: 'Put on call, Aditi Sundaram' }).click();

		expect(available.put).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ engagementId: 'engagement-1', start: '2026-12-16' }), 'id-Aditi Sundaram');
		expect(onDone).toHaveBeenCalledWith('Aditi Sundaram is on call for Millie Boyd');
	});

	it('names a Doula already on the birth as the cover on the recorded time', async () => {
		const { onDone } = await setup({ gaps: [gap], onBirth: [{ staffId: 'staff-2', name: 'Renata Alvarez' }], doulas: [] });

		await page.getByRole('button', { name: 'Put on call, Renata Alvarez' }).click();

		expect(onCall.saveGap).toHaveBeenCalledWith(
			expect.anything(),
			'practice-1',
			'engagement-1',
			expect.objectContaining({ staffId: 'staff-out', coveringStaffId: 'staff-2' }),
			'gap-1'
		);
		expect(available.put).not.toHaveBeenCalled();
		expect(onDone).toHaveBeenCalledOnce();
	});

	it('says what refused the act and stays', async () => {
		const { onDone } = await setup();
		available.put.mockRejectedValue(new Error('Not allowed'));

		await page.getByRole('button', { name: 'Put on call, Aditi Sundaram' }).click();

		await expect.element(page.getByText('Not allowed')).toBeVisible();
		expect(onDone).not.toHaveBeenCalled();
	});

	it('says a refusal that is not an Error in its own words', async () => {
		await setup();
		available.put.mockRejectedValue('no');

		await page.getByRole('button', { name: 'Put on call, Aditi Sundaram' }).click();

		await expect.element(page.getByText('We could not put the Doula on call.')).toBeVisible();
	});

	it('opens the drawer for a contractor, and for more Doulas than the rows hold', async () => {
		await setup({
			doulas: [doula('Ada One'), doula('Bea Two'), doula('Cy Three'), doula('Dot Four'), doula('Lena Vasquez', { isContractor: true, why: 'Contractor' })]
		});

		await expect.element(page.getByRole('button', { name: 'Put on call, Ada One' })).toBeVisible();
		expect(page.getByRole('button', { name: 'Put on call, Dot Four' }).elements()).toHaveLength(0);
		await page.getByRole('button', { name: 'More Doulas' }).click();

		await expect.element(page.getByRole('heading', { name: 'Millie Boyd' })).toBeVisible();
	});

	it('says so when no Doula is available', async () => {
		await setup({ doulas: [] });

		await expect.element(page.getByText('No Doula is available for these days.')).toBeVisible();
	});

	it('says so when who is available did not load, and reads again', async () => {
		available.load.mockRejectedValueOnce(new Error('boom'));
		available.load.mockResolvedValue([doula('Aditi Sundaram')]);
		await render(CoverRows, {
			practiceId: 'practice-1',
			timeZone: 'America/New_York',
			engagementId: 'engagement-1',
			clientName: 'Millie Boyd',
			start: '2026-12-16',
			end: '2026-12-16',
			gapIds: [],
			gaps: [],
			onBirth: [],
			onDone: vi.fn()
		});

		await expect.element(page.getByText('Who is available did not load.')).toBeVisible();
		await page.getByRole('button', { name: 'Try again' }).click();

		await expect.element(page.getByRole('button', { name: 'Put on call, Aditi Sundaram' })).toBeVisible();
	});
});
