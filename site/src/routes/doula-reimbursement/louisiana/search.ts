import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/doula-reimbursement/louisiana',
	related: ['/doula-reimbursement', '/tools/medicaid-doula-fees'],
	title: 'Doula reimbursement in Louisiana: who pays, and since when',
	description:
		'Louisiana Medicaid has paid doulas since January 2026, and private insurance has had to since 2024. How it happened, and a graph of the doulas on the state registry.',
	updated: '2027-01-01',
	sources: [
		{
			url: 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1332432&utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Act 270 of 2023',
			checked: '2026-12-25'
		},
		{
			url: 'https://legis.la.gov/Legis/ViewDocument.aspx?d=1235115&utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Act 182 of 2021',
			checked: '2026-12-25'
		},
		{
			url: 'https://healthlaw.org/doula-medicaid-project-february-2024-state-roundup/?utm_source=doula.cloud&utm_medium=referral',
			title: 'National Health Law Program, doula Medicaid roundup, February 2024',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.ldh.la.gov/news/DoulaRegistry?utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Department of Health, applications open for the doula registry, February 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://legis.la.gov/LEGIS/ViewDocument.aspx?d=1425484&utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Act 228 of 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://lailluminator.com/2025/08/07/medicaid-doula/?utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Illuminator, August 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://ldh.la.gov/news/doula-provider-enrollment?utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Department of Health, doula provider enrollment, December 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://ldh.la.gov/assets/oph/familyhealth/bfh-boards-comms/Doula_Registry_Board/2026/DRB-draft-meeting-minutes-01142026.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Doula Registry Board minutes, January 14, 2026',
			checked: '2026-12-25'
		},
		{
			url: 'https://ldh.la.gov/assets/oph/familyhealth/bfh-boards-comms/Doula_Registry_Board/2026/DRB_JULY-15-2026-Minutes_final-draft.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Doula Registry Board minutes, July 15, 2026',
			checked: '2026-12-25'
		},
		{
			url: 'https://ldh.la.gov/assets/oph/Center-PHCH/Center-PH/maternal/DoulaRegistryBoard/Louisiana-Doula-Registry_Board-Approved-Doulas_November-2026.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Louisiana Doula Registry, November 2026',
			checked: '2026-12-25'
		},
		{
			url: 'https://tricare.mil/FAQs/General/GEN_Doula?utm_source=doula.cloud&utm_medium=referral',
			title: 'TRICARE, questions about doulas',
			checked: '2026-12-25'
		}
	]
});
