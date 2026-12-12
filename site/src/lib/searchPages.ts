import { sectionOf, type SearchPage } from '#lib/searchPage.js';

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
 * Throws when a page names a related page that does not exist (#3255), so
 * a broken link fails the build. A bills page is let off: it exists only
 * once a snapshot does, and the frame leaves out a related page it cannot
 * find.
 */
export function checkRelated(list: SearchPage[]): SearchPage[] {
	const paths = new Set(list.map((page) => page.path));
	for (const page of list) {
		const related = page.related ?? [];
		for (const path of related) {
			if (sectionOf(path) !== 'bills' && !paths.has(path)) throw new Error(`Search page ${page.path}: related page ${path} does not exist.`);
		}
	}
	return list;
}

/**
 * Every search page on the site. A page registers itself by having a
 * `search.ts` beside its `+page.svelte`; with none, this is empty, and the
 * index is unlinked and unlisted until the first one exists.
 *
 * Kept apart from searchPage.ts, which each `search.ts` imports: this module
 * imports every `search.ts`, so one that imported it back would be a cycle.
 */
export const searchPages: SearchPage[] = checkRelated(
	collectSearchPages(
		import.meta.glob<SearchPage | undefined>('../routes/**/search.ts', { eager: true, import: 'default' })
	)
);
