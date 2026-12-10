import { PRIVACY, TERMS } from '#lib/legal.js';
import type { PracticePage } from '#lib/practicePage.js';
import { SITE_ORIGIN } from '#lib/product.js';
import { SEARCH_PAGE_INDEX_PATH, searchPageUrl, type SearchPage } from '#lib/searchPage.js';
import { searchPages } from '#lib/searchPages.js';

/**
 * sitemap.xml for the site: the home page, /pricing (#284), the Terms of Service and the
 * Privacy Policy (#1556), /support (#358), and every Practice page.
 *
 * Listed explicitly rather than discovered, so what a crawler is pointed
 * at is a decision in one place. /pilot-terms is left out on purpose
 * (#444): it is noindexed, and listing a noindexed page publishes the URL
 * the tag exists to withhold. /check-your-inbox and /on-the-list, where
 * Buttondown sends a person after the waitlist form (#1799), are left out
 * for the same reason. There is no /p/ index to list either.
 *
 * Every search page (#3082) is listed with its `updated` date as `lastmod`,
 * and so is their index once it has a page to list; with none, the index
 * is noindexed and stays out.
 *
 * A Practice page's `lastmod` is when she last published it, which is the
 * honest date for a page that changes only when she republishes.
 */
export function renderSitemap(pages: PracticePage[], searchList: SearchPage[] = searchPages): string {
	const urls = [
		`<url><loc>${SITE_ORIGIN}/</loc></url>`,
		`<url><loc>${SITE_ORIGIN}/pricing</loc></url>`,
		...[TERMS, PRIVACY].map((legalDocument) => `<url><loc>${SITE_ORIGIN}${legalDocument.path}</loc></url>`),
		`<url><loc>${SITE_ORIGIN}/support</loc></url>`,
		...pages.map(
			(page) =>
				`<url><loc>${SITE_ORIGIN}/p/${encodeURIComponent(page.slug)}</loc><lastmod>${new Date(page.publishedAt).toISOString()}</lastmod></url>`
		),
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

function searchUrls(searchList: SearchPage[]): string[] {
	if (searchList.length === 0) return [];
	const [latest] = searchList.map((page) => page.updated).toSorted((a, b) => b.localeCompare(a));
	return [{ path: SEARCH_PAGE_INDEX_PATH, updated: latest }, ...searchList].map(
		(page) => `<url><loc>${searchPageUrl(page.path)}</loc><lastmod>${page.updated}</lastmod></url>`
	);
}
