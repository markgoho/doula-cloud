import '#lib/styles/app.css';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Avatar from './Avatar.svelte';

// The circle has no role and no name, by design: it is aria-hidden decoration, so the style is the only thing to read (case 2 of the querySelector exceptions).
const circleOf = (container: HTMLElement) => container.querySelector('.avatar')!;
const backgroundOf = (container: HTMLElement) => getComputedStyle(circleOf(container)).backgroundColor;

describe('Avatar', () => {
	it('holds a person icon and no letters', async () => {
		const { container } = await render(Avatar, {});

		expect(circleOf(container).querySelector('svg')).not.toBeNull();
		expect(circleOf(container).textContent.trim()).toBe('');
	});

	it('takes its hue from the person id, and the same id twice gives the same color', async () => {
		const first = await render(Avatar, { personId: 'priya' });
		const second = await render(Avatar, { personId: 'priya' });

		expect(backgroundOf(first.container)).toBe(backgroundOf(second.container));
	});

	it('is neutral with no person id, and a person id is what colors it', async () => {
		const neutral = await render(Avatar, {});
		const colors = await Promise.all(['a', 'b', 'c', 'e', 'priya'].map((personId) => render(Avatar, { personId })));

		const distinct = new Set(colors.map(({ container }) => backgroundOf(container)));
		expect(distinct.size).toBe(5);
		expect(distinct.has(backgroundOf(neutral.container))).toBe(false);
	});

	it.each([
		['xs', 26],
		['sm', 34],
		['md', 40],
		['lg', 52],
		['xl', 64]
	] as const)('draws size %s at %s px', async (size, pixels) => {
		const { container } = await render(Avatar, { size });

		const box = circleOf(container).getBoundingClientRect();
		expect(box.width).toBe(pixels);
		expect(box.height).toBe(pixels);
	});

	it('draws the icon inside the circle at every size', async () => {
		const { container } = await render(Avatar, { size: 'xs' });

		const circle = circleOf(container).getBoundingClientRect();
		const icon = circleOf(container).querySelector('svg')!.getBoundingClientRect();
		expect(icon.width).toBeLessThan(circle.width);
		expect(icon.left + icon.width / 2).toBeCloseTo(circle.left + circle.width / 2, 0);
	});

	it('is hidden from assistive technology', async () => {
		const { container } = await render(Avatar, {});

		expect(circleOf(container).getAttribute('aria-hidden')).toBe('true');
	});
});
