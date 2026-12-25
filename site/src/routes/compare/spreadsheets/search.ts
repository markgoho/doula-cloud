import { defineSearchPage } from '#lib/searchPage.js';

// Written to a doula who runs a business on free tools (ADR-0088). Copy and
// the reason for each part: docs/copy/compare-spreadsheets.md.
export default defineSearchPage({
	path: '/compare/spreadsheets',
	related: ['/pay-per-birth', '/doula-on-call-schedule'],
	title: 'DoulaCloud or a spreadsheet for doulas',
	headline: 'Your spreadsheet works until someone else needs it',
	description:
		'When a spreadsheet and a group text are enough for a doula, where they come apart, and what moving one birth to DoulaCloud takes. DoulaCloud opens in January 2027.',
	updated: '2026-12-25'
});
