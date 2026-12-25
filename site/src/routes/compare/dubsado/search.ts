import { defineSearchPage } from '#lib/searchPage.js';
import { CHECKED, sourcesOf } from '../comparison.js';
import { comparison } from './comparison.js';

// A comparison page (#3085, ADR-0069). Copy and the reason for each line:
// docs/copy/compare-dubsado.md.
export default defineSearchPage({
	path: '/compare/dubsado',
	related: ['/pay-per-birth', '/doula-on-call-schedule'],
	title: 'DoulaCloud and Dubsado for doulas',
	headline: 'Who should pick Dubsado, and who should pick DoulaCloud',
	description:
		'Who should pick Dubsado and who should pick DoulaCloud, and what each costs for the births you take in a year. Every fact about Dubsado is from its own pages.',
	updated: CHECKED,
	sources: sourcesOf(comparison)
});
