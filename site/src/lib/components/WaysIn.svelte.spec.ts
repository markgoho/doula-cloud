import { page as testPage } from 'vitest/browser';
import { waysInQuestions } from '#lib/ask.js';
import { askCopy } from '#lib/askWords.js';
import { searchPages } from '#lib/searchPages.js';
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
		['Ask another question and get an answer now', '/ask']
	]);
});

it('gives every search page three questions, and one that has its own only those', () => {
	for (const path of ['/guides', ...searchPages.map((page) => page.path)]) {
		expect({ path, count: waysInQuestions(path, askCopy.questions).length }).toEqual({ path, count: 3 });
	}
	expect(waysInQuestions('/pay-per-birth', askCopy.questions).map(({ name }) => name)).toEqual(['quiet-month', 'twins', 'refund']);
	expect(waysInQuestions('/', askCopy.questions).every(({ page }) => page === '/')).toBe(true);
	expect(waysInQuestions('/guides', [])).toEqual([]);
	expect(waysInQuestions('/tools/medicaid-doula-fees/ohio', askCopy.questions)[0]?.name).toBe('bill-medicaid');
});
