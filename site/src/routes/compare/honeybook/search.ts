import { defineSearchPage, sinceLaunch } from '#lib/searchPage.js';
import { CHECKED } from '../comparison.js';

// A comparison page (#3085, ADR-0069). Copy and the reason for each line:
// docs/copy/compare-honeybook.md.
export default defineSearchPage({
	path: '/compare/honeybook',
	related: ['/pay-per-birth', '/doula-on-call-schedule'],
	title: 'HoneyBook alternative for doulas',
	headline: "A wedding has a date. A birth doesn't.",
	description:
		'What a birth needs from your software, what it costs by the birth, and Medicaid billing for New York. DoulaCloud and HoneyBook, for doulas.',
	updated: sinceLaunch(CHECKED)
});
