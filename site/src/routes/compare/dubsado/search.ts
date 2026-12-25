import { defineSearchPage } from '#lib/searchPage.js';
import { CHECKED } from '../comparison.js';

// A comparison page (#3085, ADR-0069). Copy and the reason for each line:
// docs/copy/compare-dubsado.md.
export default defineSearchPage({
	path: '/compare/dubsado',
	related: ['/pay-per-birth', '/doula-on-call-schedule'],
	title: 'Dubsado or DoulaCloud for doulas',
	headline: "Your client is in labor, and you're at another birth",
	description:
		'What a birth needs from your software, what a year costs, and when to pick Dubsado instead of DoulaCloud.',
	updated: CHECKED
});
