import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import BrandLockup from './BrandLockup.svelte';

async function setup({ size }: { size?: 'sm' | 'md' | 'lg' } = {}) {
	await render(BrandLockup, { size });
}

describe('BrandLockup', () => {
	it('writes the product name once, so #338 can change it in one place', async () => {
		await setup();

		await expect.element(page.getByText('DoulaCloud')).toBeVisible();
	});

	it.each(['sm', 'md', 'lg'] as const)('renders at %s', async (size) => {
		await setup({ size });

		await expect.element(page.getByText('DoulaCloud')).toBeVisible();
	});

	/*
	 * The mark beside it is decorative here on purpose: naming it would make
	 * a screen reader say the product's name twice in a row.
	 */
	it('names the product once between the mark and the words', async () => {
		await setup();

		await expect.element(page.getByRole('img', { name: 'DoulaCloud' })).not.toBeInTheDocument();
	});

	it('keeps the name for assistive technology when it draws the mark alone', async () => {
		await render(BrandLockup, { isMarkOnly: true });

		const name = page.getByText('DoulaCloud');
		await expect.element(name).toBeInTheDocument();
		expect(name.element().getBoundingClientRect().width).toBeLessThanOrEqual(1);
	});
});
