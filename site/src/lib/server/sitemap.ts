import { HELP_IS_SHOWN } from '#lib/help/shown.js';
import { sitemapPaths } from '#lib/help/pages.js';
import { pages as helpPages } from '#lib/help/written.js';
import { PRIVACY, TERMS } from '#lib/legal.js';
import type { PracticePage } from '#lib/practicePage.js';
import { SITE_ORIGIN } from '#lib/product.js';
import { requestPagePath, type RequestLink } from '#lib/requestLink.js';
import {
	pagesIn,
	SEARCH_PAGE_INDEX_PATH,
	SEARCH_PAGE_SECTION_KEYS,
	SEARCH_PAGE_SECTIONS,
	searchPageUrl,
	type SearchPage
} from '#lib/searchPage.js';
import { searchPages } from '#lib/searchPages.js';

/**
 * sitemap.xml for the site: the home page, /pricing (#284), the Terms of Service and the
 * Privacy Policy (#1556), /support (#358), and every Practice page.
 *
 * Listed explicitly rather than discovered, so what a crawler is pointed
 * at is a decision in one place. /check-your-inbox and /on-the-list, where
 * Buttondown sends a person after the waitlist form (#1799), are left out
 * on purpose: they are noindexed, and listing a noindexed page publishes
 * the URL the tag exists to withhold. There is no /p/ index to list
 * either.
 *
 * Every search page (#3082) is listed with its `updated` date as `lastmod`,
 * and so is their index once it has a page to list; with none, the index
 * is noindexed and stays out. /guides, /tools and /compare (#3070, #3255) are listed the
 * same way, each with the newest date among the pages under it.
 *
 * Every request page (#3178) is listed, with no `lastmod`: it changes only
 * when its Practice's name does, and nothing records when. Its `/sent`
 * page and the three outcome pages are noindexed and stay out, as the
 * waitlist's pages do.
 *
 * Help (ADR-0087) lists nothing until it opens, and then its question, the
 * two pages that are the same for everyone, and one reader's version of the
 * rest, which is the canonical one.
 *
 * A Practice page's `lastmod` is when she last published it, which is the
 * honest date for a page that changes only when she republishes.
 */
export function renderSitemap(
	pages: PracticePage[],
	searchList: SearchPage[] = searchPages,
	links: RequestLink[] = [],
	helpPaths: string[] = sitemapPaths(helpPages, HELP_IS_SHOWN)
): string {
	const urls = [
		`<url><loc>${SITE_ORIGIN}/</loc></url>`,
		`<url><loc>${SITE_ORIGIN}/pricing</loc></url>`,
		...[TERMS, PRIVACY].map((legalDocument) => `<url><loc>${SITE_ORIGIN}${legalDocument.path}</loc></url>`),
		`<url><loc>${SITE_ORIGIN}/support</loc></url>`,
		...pages.map(
			(page) =>
				`<url><loc>${SITE_ORIGIN}/p/${encodeURIComponent(page.slug)}</loc><lastmod>${new Date(page.publishedAt).toISOString()}</lastmod></url>`
		),
		...links.map((link) => `<url><loc>${SITE_ORIGIN}${requestPagePath(link.slug)}</loc></url>`),
		...helpPaths.map((path) => `<url><loc>${SITE_ORIGIN}${path}</loc></url>`),
		...searchUrls(searchList)
	];
	return [
		'<?xml version="1.0" encoding="utf-8" standalone="yes"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		...urls,
		'</urlset>',
		''
	].join('\n');
}

function newest(list: SearchPage[]): string | undefined {
	return list.map((page) => page.updated).toSorted((a, b) => b.localeCompare(a))[0];
}

function searchUrls(searchList: SearchPage[]): string[] {
	const latest = newest(searchList);
	if (latest === undefined) return [];
	const sections = SEARCH_PAGE_SECTION_KEYS.flatMap((key) => {
		const section = SEARCH_PAGE_SECTIONS[key];
		const sectionLatest = newest(pagesIn(key, searchList));
		return sectionLatest === undefined || !section.hasIndex ? [] : [{ path: section.path, updated: sectionLatest }];
	});
	return [{ path: SEARCH_PAGE_INDEX_PATH, updated: latest }, ...sections, ...searchList].map(
		(page) => `<url><loc>${searchPageUrl(page.path)}</loc><lastmod>${page.updated}</lastmod></url>`
	);
}
