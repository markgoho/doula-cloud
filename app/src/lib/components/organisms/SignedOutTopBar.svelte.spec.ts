import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SignedOutTopBar from './SignedOutTopBar.svelte';
// The bar's height is a token, and a component rendered on its own does
// not otherwise get the stylesheet that declares one.
import '#lib/styles/tokens.css';

async function setup() {
	await render(SignedOutTopBar);
}

describe('SignedOutTopBar', () => {
	it('carries the lockup and nothing else', async () => {
		await setup();

		await expect.element(page.getByText('DoulaCloud')).toBeVisible();
		await expect.element(page.getByRole('navigation')).not.toBeInTheDocument();
		await expect.element(page.getByRole('button')).not.toBeInTheDocument();
	});

	// The bar keeps its 60px height, so the lockup sits where it always has.
	it('is 60px tall', async () => {
		await setup();

		const banner = page.getByRole('banner');
		await expect.element(banner).toBeVisible();
		expect(getComputedStyle(banner.element()).blockSize).toBe('60px');
	});
});
