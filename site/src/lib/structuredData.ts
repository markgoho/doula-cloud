import { PRODUCT_NAME, SITE_ORIGIN } from './product.js';

export const ALTERNATE_NAME = 'Doula Cloud'; // brand:ignore: schema.org alternateName, so a search for the two-word query finds the one-word name
export const LEGAL_NAME = 'Elephantine LLC';
export const LOGO_URL = `${SITE_ORIGIN}/logo.png`;

/**
 * The home page's Organization and WebSite JSON-LD (#3066), so a search for
 * the name finds this site. `sameAs` is left out until an account is live.
 */
export function homeStructuredData() {
	const organizationId = `${SITE_ORIGIN}/#organization`;
	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'Organization',
				'@id': organizationId,
				name: PRODUCT_NAME,
				alternateName: ALTERNATE_NAME,
				legalName: LEGAL_NAME,
				url: `${SITE_ORIGIN}/`,
				logo: LOGO_URL,
				address: {
					'@type': 'PostalAddress',
					addressLocality: 'Rochester',
					addressRegion: 'NY',
					addressCountry: 'US'
				}
			},
			{
				'@type': 'WebSite',
				'@id': `${SITE_ORIGIN}/#website`,
				name: PRODUCT_NAME,
				alternateName: ALTERNATE_NAME,
				url: `${SITE_ORIGIN}/`,
				publisher: { '@id': organizationId }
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
 * The home page's whole JSON-LD element, as markup for `{@html}`.
 */
export function homeStructuredDataTag(): string {
	return `<script type="application/ld+json">${serializeForScript(homeStructuredData())}</script>`;
}
