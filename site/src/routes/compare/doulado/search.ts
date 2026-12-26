import { defineSearchPage, sinceLaunch } from '#lib/searchPage.js';
import { CHECKED } from '../comparison.js';

// A comparison page (#3085, ADR-0069). Copy and the reason for each line:
// docs/copy/compare-doulado.md.
export default defineSearchPage({
	path: '/compare/doulado',
	related: ['/pay-per-birth', '/doula-on-call-schedule'],
	title: 'Doulado alternative for doulas',
	headline: 'Pay for the births you take on, not the months between them',
	description:
		'What you pay by the birth and by the month, what it costs to send a Medicaid claim, and what your backup sees. DoulaCloud and Doulado.',
	updated: sinceLaunch(CHECKED)
});
