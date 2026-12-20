import { legislationPages } from '#lib/legislation.js';
import { statePage } from '#lib/medicaidFees.js';
import { STATE_FEES } from '#lib/medicaidFeeStates.js';
import { practicePages } from '#lib/server/practicePages.js';
import { requestLinks } from '#lib/server/requestLinks.js';
import { renderSitemap } from '#lib/server/sitemap.js';
import { searchPages } from '#lib/searchPages.js';
import { legislation, snapshot } from '../doula-legislation/data.js';
import type { RequestHandler } from './$types';

// Set here as well as in +layout.ts: a +server.ts takes no page options
// from a layout.
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- `prerender` is SvelteKit's mandated export name for this config
export const prerender = true;

// Each place's legislation page (#3242) and each bill about doulas (#3256)
// is listed beside the search pages, but not on /resources, which lists the
// hub once. A place or a bill that only mentions doulas in passing has a
// page, noindexed, and is not listed.
const pages = snapshot === undefined ? [] : legislationPages(legislation, snapshot);

// Each state's Medicaid fees page (#3326) is listed the same way: in the
// sitemap, and on /resources only through its hub. A state the research did
// not settle has a page, noindexed, and is not listed.
const statePages = STATE_FEES.filter((fees) => fees.status !== 'unconfirmed').map((fees) => statePage(fees));

export const GET: RequestHandler = () =>
	new Response(renderSitemap(practicePages, [...searchPages, ...statePages, ...pages], requestLinks), {
		headers: { 'content-type': 'application/xml' }
	});
