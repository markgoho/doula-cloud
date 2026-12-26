import { SITE_ORIGIN } from '#lib/product.js';

/**
 * A search page's one definition (#3082, ADR-0069): what its own page, the
 * sitemap, the index and the footer all read, so none of them can disagree
 * about whether the page exists.
 *
 * A page's URL is `/tools/<name>` or a state under a tool's own
 * `/tools/<name>/<state>` (#3326), `/compare/<name>`, a jurisdiction's
 * `/doula-legislation/<place>` (#3242), a state's
 * `/doula-reimbursement/<state>`, or a plain top-level slug for a job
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
	// The h1, when it isn't the title: a page that sells opens on its reader's
	// problem, and keeps the plain title for search (ADR-0088).
	headline?: string;
	// The title's opening words, when the h1 sets them apart (ReadingPage).
	titleLead?: string;
	description: string;
	// When the page last changed, a bare date. It is the sitemap's lastmod.
	updated: string;
	// Every outside fact the page states, and where it was read.
	sources?: SearchPageSource[];
	// Search pages in other sections a reader goes on to (#3255).
	related?: string[];
}

// The day every search page's words changed for launch (#3119).
const LAUNCH_DATE = '2027-01-01';

// A data page changed at launch, or when its data was last read if later.
export function sinceLaunch(date: string): string {
	return date > LAUNCH_DATE ? date : LAUNCH_DATE;
}

// The index's own address.
export const SEARCH_PAGE_INDEX_PATH = '/resources';

// The four sections a search page belongs to (#3255), named for what a
// doula came to do. Bills has no index of its own: its hub is one.
export const SEARCH_PAGE_SECTIONS = {
	guides: { name: 'Guides', kind: 'Guide', path: '/guides', title: 'Guides for doulas', hasIndex: true },
	tools: { name: 'Tools', kind: 'Tool', path: '/tools', title: 'Free tools for doulas', hasIndex: true },
	bills: { name: 'Legislation', kind: 'Legislation', path: '/doula-legislation', title: 'Bills about doulas', hasIndex: false },
	compare: {
		name: 'Compare',
		kind: 'Comparison',
		path: '/compare',
		title: 'DoulaCloud compared with other tools',
		hasIndex: true
	}
} as const;

export type SearchPageSectionKey = keyof typeof SEARCH_PAGE_SECTIONS;

export const SEARCH_PAGE_SECTION_KEYS = Object.keys(SEARCH_PAGE_SECTIONS) as SearchPageSectionKey[];

// The sections the header and the footer name: each once it has a page.
export function sectionsWithPages(list: SearchPage[]): (typeof SEARCH_PAGE_SECTIONS)[SearchPageSectionKey][] {
	return SEARCH_PAGE_SECTION_KEYS.filter((key) => pagesIn(key, list).length > 0).map(
		(key) => SEARCH_PAGE_SECTIONS[key]
	);
}

// A page's section follows from its path, so no page sits in two or none.
export function sectionOf(path: string): SearchPageSectionKey {
	const prefixed = SEARCH_PAGE_SECTION_KEYS.find((key) => {
		const sectionPath = SEARCH_PAGE_SECTIONS[key].path;
		return key !== 'guides' && (path === sectionPath || path.startsWith(`${sectionPath}/`));
	});
	return prefixed ?? 'guides';
}

// The pages in one section, in the order given.
export function pagesIn(key: SearchPageSectionKey, list: SearchPage[]): SearchPage[] {
	return list.filter((page) => sectionOf(page.path) === key);
}

// Routes that exist already, and so cannot be a top-level slug.
const TAKEN_SLUGS = new Set([
	'tools',
	'compare',
	'guides',
	'resources',
	'terms',
	'privacy',
	'support',
	'p',
	'check-your-inbox',
	'on-the-list'
]);

const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const PREFIXED_PATH = new RegExp(`^/(?:(?:compare|doula-reimbursement)/${SLUG}|(?:tools|doula-legislation)/${SLUG}(?:/${SLUG})?)$`);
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
			`Search page path "${page.path}" is outside the scheme: /tools/<name>[/<state>], /compare/<name>, /doula-legislation/<place>[/<bill>], /doula-reimbursement/<state>, or a free top-level /<slug>.`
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
