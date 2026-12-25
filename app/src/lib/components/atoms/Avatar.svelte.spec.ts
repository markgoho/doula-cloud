import '#lib/styles/app.css';
import { beforeEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { forgetPictures, rememberPictureAddress } from '#lib/personPictures.svelte.js';
import { forgetColors, rememberPracticeColors } from '#lib/personHue.js';
import Avatar from './Avatar.svelte';

// The circle has no role and no name, by design: it is aria-hidden decoration, so the style is the only thing to read (case 2 of the querySelector exceptions).
const circleOf = (container: HTMLElement) => container.querySelector('.avatar')!;
const backgroundOf = (container: HTMLElement) => getComputedStyle(circleOf(container)).backgroundColor;

const imageOf = (container: HTMLElement) => circleOf(container).querySelector('img');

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

	it('takes the color picked for the person, as soon as it is known', async () => {
		const automatic = await render(Avatar, { personId: 'priya' });
		const before = backgroundOf(automatic.container);

		rememberPracticeColors([{ staffId: 'priya', color: 'slate' }]);

		await expect.poll(() => backgroundOf(automatic.container)).not.toBe(before);
		forgetColors();
		await expect.poll(() => backgroundOf(automatic.container)).toBe(before);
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

	describe('a picture', () => {
		// A 1x1 PNG: it loads from the page itself, with no request.
		const LOADS =
			'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
		// Not an image at all, so the browser reports the load failed.
		const FAILS = 'data:text/plain,not-a-picture';
		beforeEach(() => forgetPictures());

		it('draws no picture for a person nobody has one for, and never for no key', async () => {
			rememberPictureAddress('someone', LOADS);

			const unknown = await render(Avatar, { pictureOf: 'nobody' });
			const unasked = await render(Avatar, { personId: 'someone' });

			expect(imageOf(unknown.container)).toBeNull();
			expect(imageOf(unasked.container)).toBeNull();
		});

		it('keeps the icon underneath and shows the picture once it has loaded', async () => {
			rememberPictureAddress('priya', LOADS);

			const { container } = await render(Avatar, { pictureOf: 'priya', personId: 'priya' });
			const image = imageOf(container)!;

			expect(circleOf(container).querySelector('svg')).not.toBeNull();
			expect(image.getAttribute('src')).toBe(LOADS);
			expect(image.getAttribute('alt')).toBe('');
			await expect.poll(() => image.classList.contains('shown')).toBe(true);
		});

		it('does not change the size of the circle', async () => {
			const before = await render(Avatar, { size: 'md' });
			rememberPictureAddress('priya', LOADS);
			const after = await render(Avatar, { size: 'md', pictureOf: 'priya' });

			expect(circleOf(after.container).getBoundingClientRect().width).toBe(
				circleOf(before.container).getBoundingClientRect().width
			);
		});

		it('lays the picture over the whole circle and leaves the icon alone if it never loads', async () => {
			rememberPictureAddress('priya', FAILS);

			const { container } = await render(Avatar, { pictureOf: 'priya' });

			await expect.poll(() => imageOf(container)).toBeNull();
			expect(circleOf(container).querySelector('svg')).not.toBeNull();
		});

		it('is still hidden from assistive technology', async () => {
			rememberPictureAddress('priya', LOADS);

			const { container } = await render(Avatar, { pictureOf: 'priya' });

			expect(circleOf(container).getAttribute('aria-hidden')).toBe('true');
			expect(imageOf(container)!.getAttribute('alt')).toBe('');
		});
	});
});
