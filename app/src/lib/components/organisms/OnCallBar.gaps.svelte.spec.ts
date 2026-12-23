import '#lib/styles/app.css';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { addDays } from '#lib/dayRange.js';
import { barSegments, isHole, spanWords } from '#lib/onCallBar.js';
import OnCallBar from './OnCallBar.svelte';

const from = '2026-12-15';
const to = '2027-01-18';
const day = (index: number) => addDays(from, index);

const nextFrame = () => new Promise((resolve) => {
	requestAnimationFrame(resolve);
});

interface SetupOptions {
	gapDays: number[];
	start?: number;
	end?: number;
	due?: number;
	width?: number;
	fillLabel?: () => string;
}

async function setup({ gapDays, start = 0, end = 34, due, width = 270, fillLabel }: SetupOptions) {
	const window = { start: day(start), end: day(end) };
	const segments = barSegments(
		{
			window,
			doulas: [{ staffId: 'maya', name: 'Maya Okonkwo', from: window.start, to: window.end }],
			gaps: gapDays.map((index) => ({
				id: `g${index}`,
				staffId: 'maya',
				startsAt: `${day(index)}T05:00:00Z`,
				endsAt: `${day(index + 1)}T05:00:00Z`
			}))
		},
		{ today: from, to, clock: { timeZone: 'America/New_York', changesAt: '00:00' } }
	);
	const onFill = vi.fn();
	const { container } = await render(OnCallBar, {
		name: 'Quinn Estrada',
		segments,
		from,
		to,
		today: from,
		due: due === undefined ? undefined : { day: day(due), label: 'Due' },
		isPinOnly: true,
		axis: true,
		fillLabel,
		onFill
	});
	const host = container.firstElementChild as HTMLElement;
	host.style.inlineSize = `${width}px`;
	await nextFrame();
	await nextFrame();

	// What is painted at each pixel has no accessible signal (case 2 of the rule).
	function seen() {
		const bed = container.querySelector(':scope .bed')!.getBoundingClientRect();
		const drawn: string[] = [];
		const widths = new Map<string, number>();
		for (let x = Math.ceil(bed.left); x < bed.right; x += 1) {
			const mark = document.elementFromPoint(x, bed.top + bed.height / 2)?.closest('.segment');
			if (!mark) continue;
			const box = mark.getBoundingClientRect();
			const edge = mark.clientLeft;
			if (x < box.left + edge || x > box.right - edge) continue;
			const text = mark.textContent.trim();
			if (!widths.has(text)) drawn.push(text);
			widths.set(text, (widths.get(text) ?? 0) + 1);
		}
		return { drawn, widths };
	}
	const isEachSeen = () => {
		const { drawn, widths } = seen();
		return drawn.length === segments.length
			&& segments.every((segment, index) => drawn[index]!.endsWith(spanWords(segment.start, segment.end)) && widths.get(drawn[index]!)! >= (isHole(segment) ? 24 : 4));
	};
	return { container, seen, isEachSeen, onFill };
}

describe('OnCallBar, one-day gaps beside short stretches at 320px', () => {
	it.each([
		{ name: 'a one-day stretch between two one-day gaps', gapDays: [10, 12] },
		{ name: 'a one-day stretch on the first day', gapDays: [1] },
		{ name: 'a one-day stretch on the last day', gapDays: [33] },
		{ name: 'a one-day gap between two one-day stretches', gapDays: [10, 12, 14] },
		{ name: 'a one-day gap on the first day', gapDays: [0, 2] },
		{ name: 'a one-day gap on the last day', gapDays: [32, 34] },
		{ name: 'a one-day gap on the first day, then one day', gapDays: [0], end: 1 },
		{ name: 'a three-day stretch between two one-day gaps', gapDays: [10, 14] },
		{ name: 'a week of every other day', gapDays: [10, 12, 14, 16, 18, 20] }
	])('shows every stretch and gap, in order, with $name', async (days) => {
		const { isEachSeen } = await setup(days);
		await expect.poll(isEachSeen).toBe(true);
	});

	it('gives each gap 44px to press where the lane has the room', async () => {
		const { seen, isEachSeen } = await setup({ gapDays: [10, 12] });
		await expect.poll(isEachSeen).toBe(true);
		const gaps = seen().widths.entries().filter(([text]) => text.startsWith('Nobody')).toArray();
		expect(gaps).toHaveLength(2);
		for (const [, width] of gaps) expect(width).toBeGreaterThanOrEqual(43);
	});

	it('leaves a one-day stretch its own width where the lane has the room', async () => {
		const { container } = await setup({ gapDays: [10, 12], width: 980 });
		const stretch = [...container.querySelectorAll(':scope .segment')].find((each) => each.textContent.trim().endsWith(spanWords(day(11), day(11))))!;
		expect(stretch.getBoundingClientRect().width).toBeGreaterThan(24);
	});

	it('stands each date over the day it names, beside several gaps', async () => {
		const { container } = await setup({ gapDays: [10, 12, 14] });
		const label = [...container.querySelectorAll(':scope .axis span')].find((each) => each.textContent === 'Dec 29')!.getBoundingClientRect();
		const gap = page.getByRole('button', { name: 'Nobody on call, Dec 29' }).element().getBoundingClientRect();
		expect(label.left).toBeCloseTo(gap.left, 0);
	});

	it.each([
		{ words: 'Nobody on call', fillLabel: undefined },
		{ words: 'Add a Doula', fillLabel: () => 'Add a Doula' }
	])('moves the action of a gap drawn under 24px to a full-size “$words” button under the bar', async ({ words, fillLabel }) => {
		const everyOther = Array.from({ length: 17 }, (_, index) => 2 * index + 1);
		const { container, onFill } = await setup({ gapDays: everyOther, fillLabel });
		expect(container.querySelectorAll(':scope .bed button')).toHaveLength(0);
		const buttons = page.getByRole('button').elements();
		expect(buttons).toHaveLength(17);
		for (const button of buttons) {
			const { width, height } = button.getBoundingClientRect();
			expect(Math.min(width, height)).toBeGreaterThanOrEqual(24);
		}
		await page.getByRole('button', { name: `${words}, Dec 18, Quinn Estrada` }).click();
		expect(onFill).toHaveBeenCalledWith(expect.objectContaining({ start: '2026-12-18' }));
	});

	it('keeps the due date over the stretch it falls in', async () => {
		const { container, isEachSeen } = await setup({ gapDays: [10, 12, 14], due: 13 });
		await expect.poll(isEachSeen).toBe(true);
		const pin = container.querySelector(':scope .due')!.getBoundingClientRect().left;
		const stretch = [...container.querySelectorAll(':scope .segment')].find((each) => each.textContent.trim().endsWith(spanWords(day(13), day(13))))!.getBoundingClientRect();
		expect(pin).toBeGreaterThan(stretch.left);
		expect(pin).toBeLessThan(stretch.right);
	});
});
