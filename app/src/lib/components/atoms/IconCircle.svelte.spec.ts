import '#lib/styles/app.css';
import type { ComponentProps } from 'svelte';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import IconCircle from './IconCircle.svelte';

type SetupOptions = Partial<ComponentProps<typeof IconCircle>>;

async function setup({ icon = 'receipt', ...rest }: SetupOptions = {}) {
	const { container } = await render(IconCircle, { icon, ...rest });
	return { circle: container.querySelector('span.circle')! };
}

describe('IconCircle.svelte', () => {
	it('is hidden from a screen reader, since the words beside it say what it is', async () => {
		const { circle } = await setup();

		expect(circle).toHaveAttribute('aria-hidden', 'true');
	});

	it.each(['attention', 'overdue'] as const)('tints the %s tone differently from neutral', async (tone) => {
		const { circle: neutral } = await setup();
		const neutralBackground = getComputedStyle(neutral).backgroundColor;
		const { circle } = await setup({ tone });

		expect(getComputedStyle(circle).backgroundColor).not.toBe(neutralBackground);
	});

	it('is larger at the lg size', async () => {
		const { circle: mdCircle } = await setup();
		const md = mdCircle.getBoundingClientRect().width;
		const { circle: lgCircle } = await setup({ size: 'lg' });
		const lg = lgCircle.getBoundingClientRect().width;

		expect(lg).toBeGreaterThan(md);
	});
});
