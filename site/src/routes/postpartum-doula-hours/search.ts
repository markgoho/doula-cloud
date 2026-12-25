import { defineSearchPage } from '#lib/searchPage.js';

// Written to a postpartum doula who sells care by the hour (ADR-0088). Copy,
// each fact and where it was read: docs/copy/postpartum-doula-hours.md.
export default defineSearchPage({
	path: '/postpartum-doula-hours',
	related: ['/pay-per-birth', '/compare/spreadsheets'],
	title: 'Tracking hours as a postpartum doula',
	headline: 'How many hours does this family have left?',
	description:
		'Record each night, and you and your client both see the hours left. DoulaCloud is software for running a doula practice, births or postpartum, and it opens in January 2027.',
	updated: '2026-12-25'
});
