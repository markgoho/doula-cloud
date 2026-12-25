import { page as testPage } from 'vitest/browser';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import WaysIn from './WaysIn.svelte';

it("shows its page's three questions by name, and a link to ask another", async () => {
	await render(WaysIn, { page: '/pricing' });
	await expect.element(testPage.getByRole('heading', { level: 2, name: 'Questions about DoulaCloud' })).toBeVisible();
	const links = testPage.getByRole('link').elements().map((link) => [link.textContent, link.getAttribute('href')]);
	expect(links).toEqual([
		['Do twins cost more than one baby?', '/ask#twins'],
		['What does postpartum care cost on its own?', '/ask#postpartum-only'],
		["Can I get a refund for Credits I bought and haven't used?", '/ask#refund'],
		['Ask your own question', '/ask']
	]);
});
