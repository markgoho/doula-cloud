import { defineSearchPage } from '#lib/searchPage.js';

// The hub (#3326). Kept to its own words: every page that ships JavaScript
// imports this through the page index, so it never imports the states'
// figures. Each state's page is in the sitemap through statePage().
export default defineSearchPage({
	path: '/tools/medicaid-doula-fees',
	related: ['/doula-legislation', '/how-many-doulas'],
	title: 'What Medicaid pays a doula, state by state',
	description:
		"Pick your state to see whether its Medicaid program pays doulas and, where the state's own documents give it, the rate, with a calculator for most of those states. Where it doesn't pay, see the bills about doulas there. You can use it without signing up.",
	updated: '2026-12-12'
});
