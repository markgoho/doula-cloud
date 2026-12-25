import { defineSearchPage } from '#lib/searchPage.js';
import { CHECKED } from '../comparison.js';

// A comparison page (#3085, ADR-0069). Copy and the reason for each line:
// docs/copy/compare-doulado.md.
export default defineSearchPage({
	path: '/compare/doulado',
	related: ['/pay-per-birth', '/doula-on-call-schedule'],
	title: 'Doulado or DoulaCloud for doulas',
	headline: 'Pay for the births you take on, not the months between them',
	description:
		'What a year costs by the birth and by the month, what your backup sees, and when to pick Doulado instead of DoulaCloud.',
	updated: CHECKED
});
