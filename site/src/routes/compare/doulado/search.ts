import { defineSearchPage } from '#lib/searchPage.js';
import { CHECKED, sourcesOf } from '../comparison.js';
import { comparison } from './comparison.js';

// A comparison page (#3085, ADR-0069). Copy and the reason for each line:
// docs/copy/compare-doulado.md.
export default defineSearchPage({
	path: '/compare/doulado',
	related: ['/pay-per-client', '/tools/due-date-capacity'],
	title: 'DoulaCloud and Doulado for a doula practice',
	description:
		'DoulaCloud and Doulado side by side. Each fact about Doulado is from its own pages with the day it was read, and the page says where Doulado is the better pick. DoulaCloud opens in January 2027.',
	updated: CHECKED,
	sources: sourcesOf(comparison)
});
