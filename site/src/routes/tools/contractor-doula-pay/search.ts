import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/tools/contractor-doula-pay',
	related: ['/contractor-doulas', '/doula-on-call-schedule'],
	title: 'Contractor doula pay calculator',
	description:
		'Enter a package fee and what you pay a contractor doula, as a percentage or a flat amount. See what you pay the contractor and what your agency keeps, for one client and for a month of clients. You can use it without signing up.',
	updated: '2027-01-01'
});
