import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Icon from './Icon.svelte';
import type { Properties } from './Icon.types.js';
import { componentOf } from '#testing/componentOf.js';
import * as dotsThree from './Icon/generated/dots-three.js';
import { fill, regular } from './Icon/generated/house.js';
import '#lib/styles/app.css';

type SetupOptions = Partial<Properties>;

async function setup({ name = 'check', ...rest }: SetupOptions = {}) {
	return render(componentOf<Properties>(Icon), { name, ...rest });
}

// Which drawing is on screen has no accessible signal, so it is read from the path.
function drawn(container: Element): string | null | undefined {
	return container.querySelector(':scope svg path')?.getAttribute('d');
}

function drawnFrom(markup: string): string | undefined {
	return / d="([^"]+)"/.exec(markup)?.[1];
}

describe('Icon.svelte', () => {
	it('is decorative by default', async () => {
		const { container } = await setup();

		const svg = container.querySelector('svg');
		expect(svg).toHaveAttribute('aria-hidden', 'true');
		expect(svg).not.toHaveAttribute('role');
		expect(svg).not.toHaveAttribute('aria-label');
	});

	it('exposes an accessible name and role="img" when given a label', async () => {
		await setup({ label: 'Success' });

		await expect.element(page.getByRole('img', { name: 'Success' })).toBeInTheDocument();
	});

	it('omits aria-hidden when labeled', async () => {
		const { container } = await setup({ label: 'Success' });

		expect(container.querySelector('svg')).not.toHaveAttribute('aria-hidden');
	});

	it('keeps the size it was asked for in a box with less room', async () => {
		const { container } = await setup({ size: 20 });
		container.style.inlineSize = '10px';

		expect(container.querySelector('svg')!.getBoundingClientRect().width).toBe(20);
	});

	it.each([16, 20, 32])('draws the regular weight at %ipx unless asked for another', async (size) => {
		const { container } = await setup({ name: 'house', size });

		expect(drawn(container)).toBe(drawnFrom(regular));
	});

	it('draws the filled weight when asked', async () => {
		const { container } = await setup({ name: 'house', weight: 'fill' });

		expect(drawn(container)).toBe(drawnFrom(fill));
	});

	it('keeps three dots as three dots when asked for the filled weight, which Phosphor draws as a solid bar', async () => {
		const { container } = await setup({ name: 'dots-three', weight: 'fill' });

		expect(drawn(container)).toBe(drawnFrom(dotsThree.regular));
	});

	it('marks the svg non-focusable', async () => {
		const { container } = await setup();

		expect(container.querySelector('svg')).toHaveAttribute('focusable', 'false');
	});

	it('sizes the svg from the size prop', async () => {
		const { container } = await setup({ size: 32 });

		const svg = container.querySelector('svg');
		expect(svg).toHaveAttribute('width', '32');
		expect(svg).toHaveAttribute('height', '32');
	});

	it('defaults to 24px', async () => {
		const { container } = await setup();

		expect(container.querySelector('svg')).toHaveAttribute('width', '24');
	});
});
