import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import MarketingPage from './MarketingPage.svelte';

async function setup() {
	const children = createRawSnippet(() => ({ render: () => '<h1>What DoulaCloud costs</h1>' }));
	await render(MarketingPage, { children });
}

describe('MarketingPage (#284)', () => {
	it('has the header: the mark and name linking home, then Pricing, Sign in and Start', async () => {
		await setup();
		const nav = testPage.getByRole('navigation', { name: 'Site' });
		await expect.element(testPage.getByRole('link', { name: 'DoulaCloud' })).toHaveAttribute('href', '/');
		await expect.element(nav.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
		await expect
			.element(nav.getByRole('link', { name: 'Sign in' }))
			.toHaveAttribute('href', 'https://doula-cloud-app.web.app/login');
		await expect
			.element(nav.getByRole('link', { name: 'Start' }))
			.toHaveAttribute('href', 'https://doula-cloud-app.web.app/signup');
	});

	it('puts the page in one main landmark', async () => {
		await setup();
		await expect.element(testPage.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
		expect(testPage.getByRole('main').elements()).toHaveLength(1);
	});
});
