import { defineSearchPage } from '#lib/searchPage.js';
import { CHECKED, sourcesOf } from '../comparison.js';
import { comparison } from './comparison.js';

// A comparison page (#3085, ADR-0069). Copy and the reason for each line:
// docs/copy/compare-honeybook.md.
export default defineSearchPage({
	path: '/compare/honeybook',
	related: ['/pay-per-birth', '/doula-on-call-schedule'],
	title: 'DoulaCloud and HoneyBook for doulas',
	headline: 'Who should pick HoneyBook, and who should pick DoulaCloud',
	description:
		'Who should pick HoneyBook and who should pick DoulaCloud, and what each costs for the births you take in a year. Every fact about HoneyBook is from its own pages.',
	updated: CHECKED,
	sources: sourcesOf(comparison)
});
