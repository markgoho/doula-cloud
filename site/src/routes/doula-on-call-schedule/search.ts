import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/doula-on-call-schedule',
	related: ['/tools/due-date-capacity', '/contractor-doulas'],
	title: 'Scheduling on-call and backup coverage for births',
	description:
		'How to set who is on call and who is the backup for each birth in DoulaCloud, and what you still do yourself.',
	updated: '2027-01-01'
});
