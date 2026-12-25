import { describe, expect, it } from 'vitest';

/**
 * An address with a page under it has a page of its own: a reader who trims
 * /doula-reimbursement/new-york to /doula-reimbursement lands on something,
 * and so does a crawler (the founder's rule, 2026-12-25, ADR-0069).
 */
const NO_PAGE: Record<string, string> = {
	'/p': "a Practice's own page is found from the Practice, and the site lists no Practices",
	'/request': 'where the request form lands after it is sent; the form itself is on the Practice\'s page'
};

const pages = new Set(
	Object.keys(import.meta.glob('../routes/**/+page.svelte')).map(
		(file) => file.replace('../routes', '').replace(/\/\+page\.svelte$/, '') || '/'
	)
);

function parentsOf(path: string): string[] {
	const parts = path.split('/').slice(1, -1);
	return parts.map((_, index) => `/${parts.slice(0, index + 1).join('/')}`);
}

describe('parent pages', () => {
	it('exist for every nested address', () => {
		expect(pages.size).toBeGreaterThan(10);
		const missing = [...pages].flatMap((path) => parentsOf(path)).filter((parent) => !pages.has(parent));
		expect([...new Set(missing)].toSorted((a, b) => a.localeCompare(b))).toEqual(Object.keys(NO_PAGE));
	});
});
