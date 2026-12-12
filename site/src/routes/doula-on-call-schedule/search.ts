import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/doula-on-call-schedule',
	related: ['/tools/due-date-capacity', '/contractor-doulas'],
	title: 'Scheduling on-call and backup coverage for births',
	description:
		"How to set who is on call and who is the backup for each birth in DoulaCloud, and what you still do yourself. DoulaCloud opens in January 2027.",
	updated: '2026-12-10'
});
