import '#lib/styles/app.css';
import { coveredGap } from '#testing/coveredGap.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { barSegments, type BarSource } from '#lib/onCallBar.js';
import OnCallBar from './OnCallBar.svelte';

const clock = { timeZone: 'America/New_York', changesAt: '00:00' };
const today = '2026-12-15';
const to = '2027-01-18';
const maya = { staffId: 'maya', name: 'Maya Okonkwo', from: today, to: '2027-02-01' };
const source: BarSource = {
	window: { start: '2026-12-01', end: '2027-02-01' },
	doulas: [maya],
	gaps: [{ id: 'g1', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-12T05:00:00Z' }]
};

const patternOf = (element: Element) => getComputedStyle(element).backgroundImage;

interface SetupOptions {
	source?: BarSource;
	isSolo?: boolean;
	due?: { day: string; label: string };
	hasDue?: boolean;
	axis?: boolean;
	withFill?: boolean;
	fillLabel?: () => string;
	isPinOnly?: boolean;
	changeDaysHref?: string;
	width?: number;
}

async function setup({ source: shown = source, isSolo = true, due = { day: '2027-01-04', label: 'Due Jan 4' }, hasDue = true, axis = false, withFill = true, fillLabel, isPinOnly, changeDaysHref, width }: SetupOptions = {}) {
	const onFill = vi.fn();
	const { container } = await render(OnCallBar, {
		name: 'Millie Boyd',
		segments: barSegments(shown, { today, to, clock, clientHueId: 'millie' }),
		from: today,
		to,
		today,
		isSolo,
		due: hasDue ? due : undefined,
		axis,
		fillLabel,
		isPinOnly,
		changeDaysHref,
		onFill: withFill ? onFill : undefined
	});
	if (width !== undefined) (container.firstElementChild as HTMLElement).style.inlineSize = `${width}px`;
	return { onFill, container };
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
		await expect.element(list.getByText('On call, from Jan 12')).toBeInTheDocument();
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
		await expect.element(page.getByText('Tonight')).toBeVisible();
	});

	it('puts a due date that is past the axis at its end, as a plain word', async () => {
		await setup({ due: { day: '2027-03-01', label: 'Due Mar 1' } });
		await expect.element(page.getByText('Due Mar 1')).toBeVisible();
	});

	it('puts a late due date to the left of its pin', async () => {
		await setup({ due: { day: '2027-01-15', label: 'Due Jan 15' } });
		await expect.element(page.getByText('Due Jan 15')).toBeVisible();
	});

	it('words a gap as what pressing it does, with the birth and days in its accessible name', async () => {
		const { onFill } = await setup({ fillLabel: () => 'Add a Doula' });

		const button = page.getByRole('button', { name: 'Add a Doula, Millie Boyd, Jan 10 to Jan 11' });
		await expect.element(button).toBeVisible();
		await button.click();

		expect(onFill).toHaveBeenCalledWith(expect.objectContaining({ kind: 'away' }));
	});

	it('keeps the plus alone, named in full, on a gap too narrow for words', async () => {
		await setup({
			fillLabel: () => 'Add a Doula',
			source: { ...source, gaps: [{ id: 'g1', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-11T05:00:00Z' }] }
		});

		const button = page.getByRole('button', { name: /^Add a Doula, Millie Boyd/ });
		await expect.element(button).toBeVisible();
		expect(button.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
		expect(button.element().textContent).not.toContain('Add a Doula ');
	});

	it('draws the due date as the pin alone, with its words in the group’s name', async () => {
		await setup({ isPinOnly: true });

		await expect.element(page.getByRole('group', { name: 'Millie Boyd, Due Jan 4' })).toBeVisible();
		expect(page.getByText('Due Jan 4', { exact: true }).elements()).toHaveLength(0);
	});

	it('draws no pin when the due date is past the days shown, and still no words', async () => {
		await setup({ isPinOnly: true, due: { day: '2027-03-01', label: 'Due Mar 1' } });

		expect(page.getByText('Due Mar 1', { exact: true }).elements()).toHaveLength(0);
	});

	it('names Doulas by first name when there are several', async () => {
		await setup({
			isSolo: false,
			source: { ...source, gaps: [], doulas: [{ ...maya, to: '2026-12-31' }, { staffId: 'priya', name: 'Priya Raman', from: '2027-01-01', to: '2027-02-01' }] }
		});
		await expect.element(page.getByText('Maya Okonkwo on call, Dec 15 to Dec 31')).toBeInTheDocument();
		await expect.element(page.getByText('Priya Raman on call, from Jan 1')).toBeInTheDocument();
	});

	describe('with stretches too short for a name', () => {
		const short: BarSource = {
			...source,
			gaps: [
				coveredGap('g1', '2026-12-20', '2026-12-21', 'ortega', 'Maya Ortega'),
				coveredGap('g2', '2026-12-27', '2026-12-28', 'priya', 'Priya Raman')
			]
		};

		it('names each Doula and the days held in text under the bar, and marks each stretch as its line is marked', async () => {
			await setup({ isSolo: false, source: short });

			await expect.element(page.getByText('Maya Ortega Dec 20', { exact: true })).toBeVisible();
			await expect.element(page.getByText('Priya Raman Dec 27', { exact: true })).toBeVisible();

			const stretchOf = (words: string) => page.getByText(words, { exact: true }).element().closest('li')!;
			const swatchOf = (words: string) => page.getByText(words, { exact: true }).element().previousElementSibling!;
			const ortega = patternOf(stretchOf('Maya Ortega on call, covering, Dec 20'));
			const priya = patternOf(stretchOf('Priya Raman on call, covering, Dec 27'));
			expect(ortega).not.toBe('none');
			expect(priya).not.toBe('none');
			expect(ortega).not.toBe(priya);
			expect(patternOf(swatchOf('Maya Ortega Dec 20'))).toBe(ortega);
			expect(patternOf(swatchOf('Priya Raman Dec 27'))).toBe(priya);
		});

		it('leaves the Doula with the most days plain, and gives everybody else a pattern', async () => {
			await setup({ isSolo: false, source: { ...source, gaps: [], doulas: [{ ...maya, from: '2027-01-17' }] } });

			const line = page.getByText('Maya Okonkwo from Jan 17', { exact: true });
			await expect.element(line).toBeVisible();
			expect(patternOf(line.element().previousElementSibling!)).toBe('none');
		});

		it.each([320, 390, 750, 1200])('gives every stretch a name on it or a line under the bar at %ipx, beside a gap too', async (width) => {
			const { container } = await render(OnCallBar, {
				name: 'Quinn Estrada',
				segments: barSegments(
					{
						...source,
						doulas: [{ ...maya, name: 'Bethany Kroll-Featherstone' }],
						gaps: [
							{ id: 'g1', staffId: 'maya', startsAt: '2026-12-20T05:00:00Z', endsAt: '2026-12-21T05:00:00Z' },
							{ id: 'g2', staffId: 'maya', startsAt: '2026-12-25T05:00:00Z', endsAt: '2026-12-26T05:00:00Z' }
						]
					},
					{ today, to, clock }
				),
				from: today,
				to,
				today,
				isPinOnly: true,
				onFill: vi.fn()
			});
			(container.firstElementChild as HTMLElement).style.inlineSize = `${width}px`;
			const stretches = () => [...container.querySelectorAll<HTMLElement>(':scope .segment:not(.hole)')];
			await expect.poll(() => stretches().every((stretch) => {
				const label = stretch.querySelector<HTMLElement>(':scope .label');
				return label ? label.scrollHeight <= label.clientHeight + 1 : container.querySelector(':scope .keys') !== null;
			})).toBe(true);
		});

		it.each([
			{ side: 'before', held: '2026-12-19', from: '2026-12-19', to: '2026-12-31' },
			{ side: 'after', held: '2026-12-21', from: '2026-12-15', to: '2026-12-21' }
		])('leaves a one-day stretch $side a one-day gap in sight at 288px', async ({ held, from: start, to: end }) => {
			const { container } = await render(OnCallBar, {
				name: 'Quinn Estrada',
				segments: barSegments(
					{
						window: { start, end },
						doulas: [{ ...maya, from: start, to: end }],
						gaps: [{ id: 'g1', staffId: 'maya', startsAt: '2026-12-20T05:00:00Z', endsAt: '2026-12-21T05:00:00Z' }]
					},
					{ today, to, clock }
				),
				from: today,
				to,
				today,
				isPinOnly: true,
				onFill: vi.fn()
			});
			(container.firstElementChild as HTMLElement).style.inlineSize = '288px';
			// Where each is drawn has no accessible signal (case 2 of the rule).
			await expect.poll(() => {
				const one = container.querySelector(':scope .hole')!.getBoundingClientRect();
				const drawn = [...container.querySelectorAll(':scope .segment:not(.hole)')].find((each) => each.textContent.trim().endsWith(`Dec ${Number(held.slice(-2))}`));
				const other = drawn!.getBoundingClientRect();
				return one.width >= 44 && other.width > 0 && (other.right <= one.left + 1 || other.left >= one.right - 1);
			}).toBe(true);
		});

		it('says nothing twice to a screen reader', async () => {
			await setup({ isSolo: false, source: short });

			await expect.element(page.getByText('Priya Raman Dec 27', { exact: true })).toBeVisible();
			expect(page.getByRole('list').elements()).toHaveLength(1);
		});

		it('writes no line where every stretch shows its name and days', async () => {
			const { container } = await setup({ isSolo: false, source: { ...source, gaps: [] }, width: 1200 });

			await expect.element(page.getByText('Maya Okonkwo, past Jan 18', { exact: true })).toBeVisible();
			expect(container.querySelector(':scope .keys')).toBeNull();
		});
	});

	describe('the days of every stretch and gap', () => {
		const soloShort: BarSource = {
			...source,
			doulas: [{ ...maya, to: '2027-01-12' }],
			gaps: [{ id: 'g1', staffId: 'maya', startsAt: '2026-12-20T05:00:00Z', endsAt: '2026-12-21T05:00:00Z' }]
		};

		it('writes under the bar the days that do not fit on it, gaps included, for one Doula', async () => {
			await setup({ source: soloShort, isPinOnly: true, width: 288 });

			await expect.element(page.getByText('On call to Dec 19, 21 to Jan 12', { exact: true })).toBeVisible();
			await expect.element(page.getByText('Away Dec 20', { exact: true })).toBeVisible();
			await expect.element(page.getByText('Nobody on call from Jan 13', { exact: true })).toBeVisible();
		});

		it('writes the days on the bar and no line where there is room', async () => {
			const { container } = await setup({ source: { ...source, gaps: [] }, isPinOnly: true, width: 900 });

			await expect.element(page.getByText('On call past Jan 18', { exact: true })).toBeVisible();
			expect(container.querySelector(':scope .keys')).toBeNull();
		});
	});

	describe('where the days can be changed', () => {
		const two: BarSource = {
			...source,
			gaps: [],
			doulas: [{ ...maya, to: '2026-12-31' }, { staffId: 'priya', name: 'Priya Raman', from: '2027-01-01', to: '2027-01-10' }]
		};

		it('makes each stretch the link there, named for the Doula and the days', async () => {
			await setup({ source: two, isSolo: false, changeDaysHref: '/days', width: 900 });

			await expect.element(page.getByRole('link', { name: 'Change days, Maya Okonkwo, to Dec 31' })).toHaveAttribute('href', '/days');
			await expect.element(page.getByRole('link', { name: 'Change days, Priya Raman, Jan 1 to 10' })).toBeVisible();
		});

		it('draws a plain bar where they cannot', async () => {
			await setup({ source: two, isSolo: false, width: 900 });

			await expect.element(page.getByText('Maya Okonkwo on call, Dec 15 to Dec 31')).toBeInTheDocument();
			expect(page.getByRole('link').elements()).toHaveLength(0);
		});

		it('gives a stretch of one day 24px to press where there is the room, too narrow for the pencil', async () => {
			await setup({
				source: { ...source, gaps: [], doulas: [{ ...maya, from: '2026-12-20', to: '2026-12-20' }] },
				changeDaysHref: '/days',
				isPinOnly: true,
				width: 288
			});

			const link = page.getByRole('link', { name: 'Change days, Maya Okonkwo, Dec 20' });
			await expect.poll(() => Math.round(link.element().getBoundingClientRect().width)).toBeGreaterThanOrEqual(24);
			expect(link.element().closest('li')!.querySelector(':scope .pencil')).toBeNull();
		});

		it('says who covers beside the link', async () => {
			await setup({ source: { ...source, gaps: [coveredGap('g1', '2026-12-20', '2026-12-30', 'priya', 'Priya Raman')] }, isSolo: false, changeDaysHref: '/days', width: 900 });

			await expect.element(page.getByText(', covering')).toBeInTheDocument();
		});

		it('puts one “Change days” under the bar where no stretch is wide enough to press', async () => {
			const everyOther = Array.from({ length: 17 }, (_, index) => {
				const day = new Date(Date.UTC(2026, 11, 16 + 2 * index)).toISOString().slice(0, 10);
				const next = new Date(Date.UTC(2026, 11, 17 + 2 * index)).toISOString().slice(0, 10);
				return { id: `g${index}`, staffId: 'maya', startsAt: `${day}T05:00:00Z`, endsAt: `${next}T05:00:00Z` };
			});
			await setup({ source: { ...source, gaps: everyOther }, changeDaysHref: '/days', isPinOnly: true, width: 288 });

			await expect.element(page.getByRole('link', { name: 'Change days, Millie Boyd' })).toHaveAttribute('href', '/days');
			expect(page.getByRole('link').elements()).toHaveLength(1);
		});
	});

	it('makes room for the due pin inside the segment it falls in', async () => {
		await setup({ due: { day: '2026-12-17', label: 'Due Dec 17' } });
		await expect.element(page.getByText('Due Dec 17')).toBeVisible();
	});

	it('makes room for the due pin inside a gap worded by its fill', async () => {
		await setup({ due: { day: '2027-01-10', label: 'Due Jan 10' }, fillLabel: () => 'Add a Doula' });
		await expect.element(page.getByText('Due Jan 10')).toBeVisible();
	});

	describe.each([320, 390, 1440])('at %ipx', (width) => {
		it.each(['2026-12-15', '2026-12-16', '2026-12-21', '2026-12-22', '2026-12-29', '2027-01-05', '2027-01-12', '2027-01-17', '2027-01-18'])(
			'keeps the due label for %s clear of every axis label and inside the lane',
			async (day) => {
				const { container } = await render(OnCallBar, {
					name: 'Millie Boyd',
					segments: barSegments(source, { today, to, clock, clientHueId: 'millie' }),
					from: today,
					to,
					today,
					isSolo: true,
					due: { day, label: `Due ${day.slice(5)}` },
					axis: true
				});
				const host = container.firstElementChild as HTMLElement;
				host.style.inlineSize = `${width}px`;
				void host.offsetWidth;
				const lane = host.getBoundingClientRect();
				const label = container.querySelector(':scope .due .text')!.getBoundingClientRect();
				expect(label.left).toBeGreaterThanOrEqual(lane.left - 1);
				expect(label.right).toBeLessThanOrEqual(lane.right + 1);
				for (const mark of container.querySelectorAll(':scope .axis span')) {
					if (getComputedStyle(mark).visibility === 'hidden') continue;
					const box = mark.getBoundingClientRect();
					const isApart = box.right <= label.left || box.left >= label.right || box.bottom <= label.top + 0.5 || box.top >= label.bottom - 0.5;
					expect(isApart, `${mark.textContent} against ${day}`).toBe(true);
				}
			}
		);
	});
});
