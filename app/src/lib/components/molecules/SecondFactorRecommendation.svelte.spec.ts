import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import SecondFactorRecommendation from './SecondFactorRecommendation.svelte';

if (!customElements.get('stack-l')) registerLayoutPrimitives();

async function setup({ onClose = vi.fn(() => Promise.resolve()) }: { onClose?: () => Promise<void> } = {}) {
	await render(SecondFactorRecommendation, {
		props: { returnTo: '/practices/p-1', onClose }
	});
	return { onClose };
}

describe('SecondFactorRecommendation.svelte', () => {
	it('is a region named by its heading, with no paragraph under it', async () => {
		await setup();

		await expect
			.element(page.getByRole('region', { name: 'Add a second step when you sign in' }))
			.toBeVisible();
		expect(page.getByText(/you type a code/).elements()).toHaveLength(0);
	});

	it('has one link, to enrollment, which comes back to the screen she is on', async () => {
		await setup();

		const link = page.getByRole('link', { name: 'Set up two-factor authentication' });
		await expect.element(link).toHaveAttribute('href', '/mfa/enroll?returnTo=%2Fpractices%2Fp-1');
		expect(page.getByRole('link').elements()).toHaveLength(1);
	});

	it('asks the caller to record the close', async () => {
		const { onClose } = await setup();

		await page.getByRole('button', { name: 'Close' }).click();

		expect(onClose).toHaveBeenCalledOnce();
	});

	it('says so when the close did not work, and stays', async () => {
		await setup({ onClose: () => Promise.reject(new Error('nope')) });

		await page.getByRole('button', { name: 'Close' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Could not close this message. Try again.');
		await expect.element(page.getByRole('button', { name: 'Close' })).toBeVisible();
	});
});
