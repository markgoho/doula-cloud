import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import AboutSection from './AboutSection.svelte';
import StartSection from './StartSection.svelte';
import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { SIGNUP_URL } from '#lib/product.js';

describe.each([
	['StartSection', StartSection, 'Set up your practice'],
	['AboutSection', AboutSection, 'About DoulaCloud']
])('%s', (_name, component, heading) => {
	it('has a heading and leads to signup, with no form', async () => {
		const { container } = await render(component);
		await expect.element(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Start' })).toHaveAttribute('href', SIGNUP_URL);
		expect(container.querySelector('form')).toBeNull();
	});
});

describe('AboutSection', () => {
	it('says what DoulaCloud is, with the price in force', async () => {
		await render(AboutSection);
		const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
		expect(document.body.textContent.replaceAll(/\s+/g, ' ')).toContain(
			`I built DoulaCloud, software for running a doula practice. ${price} for each birth you take on. Your first three are free.`
		);
	});
});
