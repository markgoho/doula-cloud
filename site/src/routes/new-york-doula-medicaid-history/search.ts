import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/new-york-doula-medicaid-history',
	related: ['/tools/medicaid-doula-fees', '/how-many-doulas'],
	title: 'How New York Medicaid came to pay doulas',
	description:
		'New York Medicaid went from a pilot in one county to 473 enrolled doulas in December 2026. What changed each year, what it pays, and a graph of the counts the state published.',
	updated: '2026-12-25',
	sources: [
		{
			url: 'https://www.health.ny.gov/health_care/medicaid/program/doula/docs/2026/pilot_summary.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'New York State Medicaid Doula Services Pilot Summary',
			checked: '2026-12-25'
		},
		{
			url: 'https://nysenate.gov/sites/default/files/new_york_state_department_of_health_-_testimony.docx25736.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'State Health Department testimony to the Senate, March 2023',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.nysenate.gov/sites/default/files/admin/structure/media/manage/filefile/a/2023-08/brouk-doula-medicaid-report_0.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'New York State Doula Medicaid Benefit Design, Senator Samra Brouk',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.governor.ny.gov/news/governor-hochul-takes-infant-and-maternal-mortality-crisis?utm_source=doula.cloud&utm_medium=referral',
			title: "Governor Hochul's announcement of the doula directory law, November 2023",
			checked: '2026-12-25'
		},
		{
			url: 'https://www.health.ny.gov/health_care/medicaid/program/doula/overview.htm?utm_source=doula.cloud&utm_medium=referral',
			title: 'Doula Services Overview, with the slides from each meeting',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.health.ny.gov/health_care/medicaid/program/doula/directory/directory.htm?utm_source=doula.cloud&utm_medium=referral',
			title: 'NYS Medicaid Fee-for-Service Doula Directory',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.nyc.gov/assets/doh/downloads/pdf/csi/doula-report-2026.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'The State of Doula Care in NYC 2026',
			checked: '2026-12-25'
		}
	]
});
