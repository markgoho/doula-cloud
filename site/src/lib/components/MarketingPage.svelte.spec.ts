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
	it('puts the page in one main landmark', async () => {
		await setup();
		await expect.element(testPage.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
		expect(testPage.getByRole('main').elements()).toHaveLength(1);
	});

	it('draws no header of its own: the layout owns it', async () => {
		await setup();
		expect(testPage.getByRole('banner').elements()).toHaveLength(0);
	});
});
