import type { SearchPage } from '#lib/searchPage.js';

/**
 * The pages of a set of modules, each a `search.ts` whose default export is a
 * `defineSearchPage(...)`, in path order so a build is the same every time. A
 * module whose default is `undefined` is a page with nothing to show in this
 * build, such as /doula-legislation before its first snapshot (#3242), and is
 * left out.
 */
export function collectSearchPages(modules: Record<string, SearchPage | undefined>): SearchPage[] {
	return Object.values(modules)
		.filter((page) => page !== undefined)
		.toSorted((a, b) => a.path.localeCompare(b.path));
}

/**
 * Every search page on the site. A page registers itself by having a
 * `search.ts` beside its `+page.svelte`; with none, this is empty, and the
 * index is unlinked and unlisted until the first one exists.
 *
 * Kept apart from searchPage.ts, which each `search.ts` imports: this module
 * imports every `search.ts`, so one that imported it back would be a cycle.
 */
export const searchPages: SearchPage[] = collectSearchPages(
	import.meta.glob<SearchPage | undefined>('../routes/**/search.ts', { eager: true, import: 'default' })
);
