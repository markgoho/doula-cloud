import { legislationPages } from '#lib/legislation.js';
import { practicePages } from '#lib/server/practicePages.js';
import { requestLinks } from '#lib/server/requestLinks.js';
import { renderSitemap } from '#lib/server/sitemap.js';
import { searchPages } from '#lib/searchPages.js';
import { legislation, snapshot } from '../doula-legislation/data.js';
import type { RequestHandler } from './$types';

// Set here as well as in +layout.ts: a +server.ts takes no page options
// from a layout.
// eslint-disable-next-line unicorn/consistent-boolean-name -- `prerender` is SvelteKit's mandated export name for this config
export const prerender = true;

// Each place's legislation page (#3242) and each bill about doulas (#3256)
// is listed beside the search pages, but not on /resources, which lists the
// hub once. A place or a bill that only mentions doulas in passing has a
// page, noindexed, and is not listed.
const pages = snapshot === undefined ? [] : legislationPages(legislation, snapshot);

export const GET: RequestHandler = () =>
	new Response(renderSitemap(practicePages, [...searchPages, ...pages], requestLinks), {
		headers: { 'content-type': 'application/xml' }
	});
