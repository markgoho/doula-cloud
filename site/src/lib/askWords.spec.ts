import { expect, it } from 'vitest';
import { askCopy, pick } from '#lib/askWords.js';
import { TERMS, creditPriceForCopy } from '#lib/legal.js';
import { pages as helpPages } from '#lib/help/written.js';
import { sitemapPaths } from '#lib/help/pages.js';
import { searchPages } from '#lib/searchPages.js';

it('reads the copy document, and refuses a name it does not have', () => {
	expect(pick(askCopy.page, ['button'])).toEqual({ button: 'Ask' });
	expect(() => pick(askCopy.lines, ['nothing'])).toThrow('no line named "nothing"');
});

it('names in two fixed lines the Help page that api/internal/question links there (#4678)', () => {
	expect(askCopy.lines['unknown']).toContain('Help');
	expect(askCopy.lines['person']).toContain('Signing in');
	expect(askCopy.lines['person']).toContain('hello@doula.cloud');
	expect(sitemapPaths(helpPages)).toEqual(expect.arrayContaining(['/help', '/help/signing-in']));
});

it('has three questions for each page that shows them', () => {
	const tools = searchPages.map((page) => page.path).filter((path) => path.startsWith('/compare/') && path !== '/compare/spreadsheets');
	for (const path of ['/ask', '/', '/pricing', ...tools]) {
		expect({ path, count: askCopy.questions.filter((question) => question.page === path).length }).toEqual({ path, count: 3 });
	}
});

it('states in each saved answer only what one, three or six births cost at the newest price', () => {
	const newest = TERMS.versions.at(-1)!;
	const right = [1, 3, 6].map((births) => creditPriceForCopy(newest, births));
	const stated = askCopy.saved.flatMap(({ answer }) => answer.match(/\$\d[\d,]*\d/g) ?? []);
	expect(new Set(stated)).toEqual(new Set(right));
});
