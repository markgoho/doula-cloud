import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { SIGNUP_URL } from '#lib/product.js';
import StartPanel from './StartPanel.svelte';
import StartSection from './StartSection.svelte';

const price = creditPriceForCopy(versionInForce(TERMS, new Date()));

async function expectTheOffer(heading: string) {
	await expect
		.element(testPage.getByRole('heading', { level: 2, name: heading }))
		.toBeVisible();
	await expect.element(testPage.getByText('without a credit card', { exact: false })).toBeVisible();
	await expect
		.element(testPage.getByRole('link', { name: 'Take my first three births free' }))
		.toHaveAttribute('href', SIGNUP_URL);
}

describe('StartSection', () => {
	it('asks for one thing, signup, and says that no card is needed', async () => {
		await render(StartSection);
		await expectTheOffer('Try DoulaCloud on your next three births');
		await expect.element(testPage.getByText(`it's ${price} a birth.`, { exact: false })).toBeVisible();
	});
});

describe('StartPanel', () => {
	it('asks for one thing, signup, and says that no card is needed', async () => {
		await render(StartPanel);
		await expectTheOffer('Try it on your next three births');
		await expect.element(testPage.getByText('You can set up your practice', { exact: false })).toBeVisible();
	});

	it('says agency on the page for an agency, and prints what a page adds', async () => {
		const children = createRawSnippet(() => ({ render: () => '<p>One more line.</p>' }));
		await render(StartPanel, { business: 'agency', children });
		await expect.element(testPage.getByText('You can set up your agency', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('One more line.')).toBeVisible();
	});
});
