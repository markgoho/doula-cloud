import { defineSearchPage } from '#lib/searchPage.js';

// Copy and the reason for each line: docs/copy/doula-on-call-schedule.md.
export default defineSearchPage({
	path: '/doula-on-call-schedule',
	related: ['/contractor-doulas', '/doula-payment-schedule'],
	title: 'On-call schedules and backup for doulas',
	headline: "You're at one birth when another client calls",
	description:
		'Put your backup on a birth before you need one, and see which days nobody is on call. DoulaCloud is software for running a doula practice, and it opens in January 2027.',
	updated: '2026-12-25'
});
