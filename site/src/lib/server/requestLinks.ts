import { collectRequestLinks, type RequestLink } from '#lib/requestLink.js';

/**
 * Every request link that is on, read at build time from the files
 * scripts/sync-practice-pages.ts wrote into site/request-links/ (#3178).
 *
 * A glob, as practicePages.ts reads its directory, and with the same
 * answer for an absent one: a local build and a PR preview have no
 * database credential, and build the site with no request pages.
 */
export const requestLinks: RequestLink[] = collectRequestLinks(
	import.meta.glob<RequestLink>('/request-links/*.json', { eager: true, import: 'default' })
);
