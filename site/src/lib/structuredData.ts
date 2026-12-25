import type { PracticePage } from './practicePage.js';
import { PRODUCT_NAME, SITE_ORIGIN } from './product.js';
import { SEARCH_PAGE_SECTIONS, searchPageUrl, sectionOf, type SearchPage } from './searchPage.js';

export const ALTERNATE_NAME = 'Doula Cloud'; // brand:ignore: schema.org alternateName, so a search for the two-word query finds the one-word name
export const LEGAL_NAME = 'Elephantine LLC';
export const LOGO_URL = `${SITE_ORIGIN}/logo.png`;

// The profiles that are ours (#3901).
const PROFILES = [
	'https://www.facebook.com/profile.php?id=61597576575595',
	'https://www.instagram.com/doulacloud/',
	'https://www.youtube.com/@doulacloud',
	'https://www.tiktok.com/@doulacloud'
];
const CONTACT_EMAIL = 'hello@doula.cloud';

const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;
const WEBSITE_ID = `${SITE_ORIGIN}/#website`;

/**
 * The home page's Organization and WebSite JSON-LD (#3066), so a search for
 * the name finds this site.
 */
export function homeStructuredData() {
	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'Organization',
				'@id': ORGANIZATION_ID,
				name: PRODUCT_NAME,
				alternateName: ALTERNATE_NAME,
				legalName: LEGAL_NAME,
				description: `${PRODUCT_NAME} is software for running a doula practice.`,
				url: `${SITE_ORIGIN}/`,
				logo: LOGO_URL,
				email: CONTACT_EMAIL,
				contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: CONTACT_EMAIL },
				sameAs: PROFILES,
				address: {
					'@type': 'PostalAddress',
					addressLocality: 'Rochester',
					addressRegion: 'NY',
					addressCountry: 'US'
				}
			},
			{
				'@type': 'WebSite',
				'@id': WEBSITE_ID,
				name: PRODUCT_NAME,
				alternateName: [ALTERNATE_NAME, new URL(SITE_ORIGIN).host],
				url: `${SITE_ORIGIN}/`,
				publisher: { '@id': ORGANIZATION_ID }
			}
		]
	};
}

/*
 * JSON safe inside a script element: no `<` survives to open a closing
 * script tag or a comment.
 */
export function serializeForScript(data: unknown): string {
	return JSON.stringify(data).replaceAll('<', String.raw`\u003c`);
}

/**
 * A whole JSON-LD element, as markup for `{@html}`.
 */
export function structuredDataTag(data: unknown): string {
	return `<script type="application/ld+json">${serializeForScript(data)}</script>`;
}

interface PageFacts {
	path: string;
	title: string;
	description?: string;
	// A bare date. Left out where the page prints none.
	updated?: string;
}

interface Crumb {
	name: string;
	path: string;
}

/*
 * One page of ours (#4336): the page, the site and publisher it belongs to,
 * and its trail from the home page. The site and publisher are repeated on
 * each page because a reader of one page's data does not follow an id to
 * another page.
 */
function pageStructuredData(type: 'Article' | 'CollectionPage' | 'WebPage', page: PageFacts, parents: Crumb[]) {
	const url = searchPageUrl(page.path);
	const trail = [{ name: PRODUCT_NAME, path: '/' }, ...parents, { name: page.title, path: page.path }];
	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': type,
				'@id': `${url}#page`,
				url,
				[type === 'Article' ? 'headline' : 'name']: page.title,
				description: page.description,
				dateModified: page.updated,
				inLanguage: 'en-US',
				isPartOf: { '@id': WEBSITE_ID },
				publisher: { '@id': ORGANIZATION_ID }
			},
			{
				'@type': 'BreadcrumbList',
				itemListElement: trail.map((crumb, index) => ({
					'@type': 'ListItem',
					position: index + 1,
					name: crumb.name,
					item: searchPageUrl(crumb.path)
				}))
			},
			{ '@type': 'WebSite', '@id': WEBSITE_ID, name: PRODUCT_NAME, url: `${SITE_ORIGIN}/` },
			{ '@type': 'Organization', '@id': ORGANIZATION_ID, name: PRODUCT_NAME, url: `${SITE_ORIGIN}/`, logo: LOGO_URL }
		]
	};
}

/**
 * A search page's data. A guide or a comparison is an Article; a tool or a
 * page of bills is a WebPage. `parents` are the pages between its section and
 * itself, such as a bill's place.
 */
export function searchPageStructuredData(page: SearchPage, parents: SearchPage[] = []) {
	const key = sectionOf(page.path);
	const section = SEARCH_PAGE_SECTIONS[key];
	const above = page.path === section.path ? [] : [{ name: section.name, path: section.path }];
	return pageStructuredData(key === 'guides' || key === 'compare' ? 'Article' : 'WebPage', page, [
		...above,
		...parents.map(({ title, path }) => ({ name: title, path }))
	]);
}

export function indexStructuredData(page: PageFacts) {
	return pageStructuredData('CollectionPage', page, []);
}

export function plainPageStructuredData(page: PageFacts) {
	return pageStructuredData('WebPage', page, []);
}

/**
 * A page of Help (ADR-0087), by its canonical address, with the pages between
 * the home page and itself.
 */
export function helpStructuredData(page: PageFacts, parents: Crumb[]) {
	return pageStructuredData('WebPage', page, parents);
}

/**
 * A Practice's own page describes the Practice, not DoulaCloud. It is an
 * Organization and not a LocalBusiness, which needs a street address the
 * page does not have.
 */
export function practiceStructuredData(page: PracticePage) {
	const url = searchPageUrl(`/p/${page.slug}`);
	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'Organization',
				'@id': `${url}#practice`,
				name: page.name,
				description: page.serviceDescription,
				url,
				email: page.supportEmail
			}
		]
	};
}
