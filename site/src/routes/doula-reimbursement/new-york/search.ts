import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/doula-reimbursement/new-york',
	related: ['/tools/medicaid-doula-fees', '/how-many-doulas'],
	title: 'Doula reimbursement in New York: who pays, and since when',
	description:
		"New York Medicaid pays doulas up to $1,500 a pregnancy. Private insurance doesn't have to pay. What changed each year since 2018, and a graph of the doulas enrolled.",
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
		},
		{
			url: 'https://www.nyc.gov/health/doula?utm_source=doula.cloud&utm_medium=referral',
			title: 'Doula care, New York City Health Department',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.nysenate.gov/legislation/bills/2025/S6494?utm_source=doula.cloud&utm_medium=referral',
			title: 'New York Senate Bill S6494, 2025-2026 session',
			checked: '2026-12-25'
		},
		{
			url: 'https://tricare.mil/FAQs/General/GEN_Doula?utm_source=doula.cloud&utm_medium=referral',
			title: 'TRICARE, questions about doulas',
			checked: '2026-12-25'
		}
	]
});
