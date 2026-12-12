import { SITE_ORIGIN } from '#lib/product.js';

/**
 * A search page's one definition (#3082, ADR-0069): what its own page, the
 * sitemap, the index and the footer all read, so none of them can disagree
 * about whether the page exists.
 *
 * A page's URL is `/tools/<name>`, `/compare/<name>`, a jurisdiction's
 * `/doula-legislation/<place>` (#3242), or a plain top-level slug for a job
 * page or a data page.
 */
export interface SearchPageSource {
	// The outside page the fact came from, its own public page.
	url: string;
	// The document's name, as its own page calls it.
	title: string;
	// The day the fact was read there, a bare date.
	checked: string;
}

export interface SearchPage {
	path: string;
	title: string;
	description: string;
	// When the page last changed, a bare date. It is the sitemap's lastmod.
	updated: string;
	// Every outside fact the page states, and where it was read.
	sources?: SearchPageSource[];
}

// The index's own address.
export const SEARCH_PAGE_INDEX_PATH = '/resources';

// The two prefixes that have an index page of their own (#3070), and what
// each is called, so a reader who trims a URL back to /tools or /compare
// lands on a page and not on the host's 404.
export const SEARCH_PAGE_SECTIONS = {
	tools: { path: '/tools', title: 'Free tools for doulas' },
	compare: { path: '/compare', title: 'DoulaCloud compared with other tools' }
} as const;

// The pages under one prefix, such as /tools, in the order given.
export function pagesUnder(prefix: string, list: SearchPage[]): SearchPage[] {
	return list.filter((page) => page.path.startsWith(`${prefix}/`));
}

// Routes that exist already, and so cannot be a top-level slug.
const TAKEN_SLUGS = new Set([
	'tools',
	'compare',
	'resources',
	'terms',
	'privacy',
	'support',
	'p',
	'check-your-inbox',
	'on-the-list'
]);

const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const PREFIXED_PATH = new RegExp(`^/(?:(?:tools|compare)/${SLUG}|doula-legislation/${SLUG}(?:/${SLUG})?)$`);
const TOP_LEVEL_PATH = new RegExp(`^/(${SLUG})$`);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function assertDate(label: string, value: string, path: string): void {
	if (!DATE.test(value) || Number.isNaN(Date.parse(value))) {
		throw new Error(`Search page ${path}: ${label} "${value}" is not a date like 2026-12-09.`);
	}
}

/**
 * Declares a search page. Throws on a path outside the URL scheme or a bad
 * date, so a mistake fails the build and not a crawler.
 */
export function defineSearchPage(page: SearchPage): SearchPage {
	const topLevel = TOP_LEVEL_PATH.exec(page.path)?.[1];
	const isInScheme = PREFIXED_PATH.test(page.path) || (topLevel !== undefined && !TAKEN_SLUGS.has(topLevel));
	if (!isInScheme) {
		throw new Error(
			`Search page path "${page.path}" is outside the scheme: /tools/<name>, /compare/<name>, /doula-legislation/<place>[/<bill>], or a free top-level /<slug>.`
		);
	}
	if (page.title.trim() === '' || page.description.trim() === '') {
		throw new Error(`Search page ${page.path} needs a title and a description.`);
	}
	assertDate('updated', page.updated, page.path);
	const sources = page.sources ?? [];
	for (const source of sources) {
		assertDate('checked', source.checked, page.path);
		if (source.title.trim() === '') {
			throw new Error(`Search page ${page.path}: source "${source.url}" needs a title.`);
		}
		if (!URL.canParse(source.url)) {
			throw new Error(`Search page ${page.path}: source "${source.url}" is not a URL.`);
		}
	}
	return page;
}

// The absolute URL a search page names as canonical.
export function searchPageUrl(path: string): string {
	return `${SITE_ORIGIN}${path}`;
}
