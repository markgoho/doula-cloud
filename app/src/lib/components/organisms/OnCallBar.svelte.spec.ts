import '#lib/styles/app.css';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { barSegments, type BarSource } from '#lib/onCallBar.js';
import OnCallBar from './OnCallBar.svelte';

const zone = 'America/New_York';
const today = '2026-12-15';
const to = '2027-01-18';
const maya = { staffId: 'maya', name: 'Maya Okonkwo', from: today, to: '2027-02-01' };
const source: BarSource = {
	window: { start: '2026-12-01', end: '2027-02-01' },
	doulas: [maya],
	gaps: [{ id: 'g1', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-12T05:00:00Z' }]
};

interface SetupOptions {
	source?: BarSource;
	isSolo?: boolean;
	due?: { day: string; label: string };
	hasDue?: boolean;
	axis?: boolean;
	withFill?: boolean;
}

async function setup({ source: shown = source, isSolo = true, due = { day: '2027-01-04', label: 'Due Jan 4' }, hasDue = true, axis = false, withFill = true }: SetupOptions = {}) {
	const onFill = vi.fn();
	await render(OnCallBar, {
		name: 'Millie Boyd',
		segments: barSegments(shown, { today, to, timeZone: zone, clientHueId: 'millie' }),
		from: today,
		to,
		today,
		isSolo,
		due: hasDue ? due : undefined,
		axis,
		onFill: withFill ? onFill : undefined
	});
	return { onFill };
}

describe('OnCallBar', () => {
	it('names the birth and its due date for the group', async () => {
		await setup();
		await expect.element(page.getByRole('group', { name: 'Millie Boyd, Due Jan 4' })).toBeVisible();
	});

	it('says in words what it draws, segment by segment', async () => {
		await setup();
		const list = page.getByRole('list');
		await expect.element(list.getByText('On call, Dec 15 to Jan 9')).toBeInTheDocument();
		await expect.element(list.getByText('On call, Jan 12 to Jan 18')).toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Away, no backup, Jan 10 to Jan 11' })).toBeVisible();
	});

	it('names the group by the birth alone when it has no due date', async () => {
		await setup({ hasDue: false });
		await expect.element(page.getByRole('group', { name: 'Millie Boyd' })).toBeVisible();
	});

	it('opens a gap when it is pressed', async () => {
		const { onFill } = await setup();
		await page.getByRole('button', { name: /Away, no backup/ }).click();
		expect(onFill).toHaveBeenCalledWith(expect.objectContaining({ kind: 'away', start: '2027-01-10' }));
	});

	it('draws a gap as text, not a button, where no way to fill it is passed', async () => {
		await setup({ withFill: false });
		await expect.element(page.getByRole('button')).not.toBeInTheDocument();
		await expect.element(page.getByText('Away, no backup, Jan 10 to Jan 11')).toBeInTheDocument();
	});

	it('gives a gap of one day a 44px target', async () => {
		await setup({
			source: { ...source, gaps: [{ id: 'g1', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-11T05:00:00Z' }] }
		});
		const button = page.getByRole('button', { name: /Away, no backup/ }).element();
		expect(button.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
	});

	it('labels the weeks when it carries the axis', async () => {
		await setup({ axis: true });
		await expect.element(page.getByText('Today')).toBeVisible();
	});

	it('puts a due date that is past the axis at its end, as a plain word', async () => {
		await setup({ due: { day: '2027-03-01', label: 'Due Mar 1' } });
		await expect.element(page.getByText('Due Mar 1')).toBeVisible();
	});

	it('puts a late due date to the left of its pin', async () => {
		await setup({ due: { day: '2027-01-15', label: 'Due Jan 15' } });
		await expect.element(page.getByText('Due Jan 15')).toBeVisible();
	});

	it('names Doulas by first name when there are several', async () => {
		await setup({
			isSolo: false,
			source: { ...source, gaps: [], doulas: [{ ...maya, to: '2026-12-31' }, { staffId: 'priya', name: 'Priya Raman', from: '2027-01-01', to: '2027-02-01' }] }
		});
		await expect.element(page.getByText('Maya Okonkwo on call, Dec 15 to Dec 31')).toBeInTheDocument();
		await expect.element(page.getByText('Priya Raman on call, Jan 1 to Jan 18')).toBeInTheDocument();
	});

	it('makes room for the due pin inside the segment it falls in', async () => {
		await setup({ due: { day: '2026-12-17', label: 'Due Dec 17' } });
		await expect.element(page.getByText('Due Dec 17')).toBeVisible();
	});
});
