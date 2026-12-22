import { defineSearchPage } from '#lib/searchPage.js';

const UTM = 'utm_source=doula.cloud&utm_medium=referral';

export default defineSearchPage({
	path: '/tools/due-date-capacity',
	related: ['/doula-on-call-schedule', '/pay-per-client'],
	title: 'A due date planner that shows which months are full',
	description:
		"Enter your clients' due dates and how many births you take a month, and see which months are full. You can use it without signing up.",
	updated: '2027-01-01',
	sources: [
		{
			url: `https://pubmed.ncbi.nlm.nih.gov/24150030/?${UTM}`,
			title: 'ACOG Committee Opinion No 579: Definition of term pregnancy (Obstetrics and Gynecology, 2013)',
			checked: '2026-12-11'
		},
		{
			url: `https://publications.smfm.org/publications/148-acog-committee-opinion-579-definition-of-term-pregnancy?${UTM}`,
			title: 'Definition of Term Pregnancy, ACOG Committee Opinion No. 579 (Society for Maternal-Fetal Medicine)',
			checked: '2026-12-11'
		},
		{
			url: `https://www.cdc.gov/nchs/products/databriefs/db507.htm?${UTM}`,
			title: 'Births in the United States, 2023 (NCHS Data Brief No. 507)',
			checked: '2026-12-11'
		}
	]
});
