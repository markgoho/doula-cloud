import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/doula-reimbursement/rhode-island',
	related: ['/doula-reimbursement', '/tools/medicaid-doula-fees'],
	title: 'Doula reimbursement in Rhode Island: who pays, and since when',
	description:
		'Rhode Island Medicaid pays doulas up to $1,500 a pregnancy, and private insurance has to pay too. What changed each year since the first bill in 2019.',
	updated: '2027-01-01',
	sources: [
		{
			url: 'https://webserver.rilegislature.gov/Statutes/TITLE27/27-18/27-18-87.htm?utm_source=doula.cloud&utm_medium=referral',
			title: 'Rhode Island General Laws 27-18-87, perinatal doula services',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.ricertboard.org/certified-perinatal-doula-cpd?utm_source=doula.cloud&utm_medium=referral',
			title: 'Rhode Island Certification Board, Certified Perinatal Doula',
			checked: '2026-12-25'
		},
		{
			url: 'https://webserver.rilegislature.gov/BillText19/SenateText19/S0678aa.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Rhode Island Senate Bill 678 of 2019',
			checked: '2026-12-25'
		},
		{
			url: 'https://webserver.rilegislature.gov/BillText20/SenateText20/S2124.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Rhode Island Senate Bill 2124 of 2020',
			checked: '2026-12-25'
		},
		{
			url: 'https://eohhs.ri.gov/sites/g/files/xkgbur226/files/2021-09/response-to-comments-doula-093021.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Rhode Island health office, responses to public comments on doula pay, 2021',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.medicaid.gov/medicaid/spa/downloads/RI-21-0013.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Rhode Island State Plan Amendment 21-0013',
			checked: '2026-12-25'
		},
		{
			url: 'https://healthlaw.org/current-state-of-doula-medicaid-implementation-efforts-in-november-2022/?utm_source=doula.cloud&utm_medium=referral',
			title: 'National Health Law Program, doula Medicaid efforts, November 2022',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.govinfo.gov/content/pkg/GOVPUB-L36_100-PURL-gpo223667/pdf/GOVPUB-L36_100-PURL-gpo223667.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: "U.S. Department of Labor Women's Bureau, Expanding and Diversifying the Doula Workforce",
			checked: '2026-12-25'
		},
		{
			url: 'https://eohhs.ri.gov/sites/g/files/xkgbur226/files/2023-07/Doula%20Services%20Manual%20July%202023%20V1.2_0.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Rhode Island Medicaid Doula Services Manual, July 2023',
			checked: '2026-12-25'
		},
		{
			url: 'https://tricare.mil/FAQs/General/GEN_Doula?utm_source=doula.cloud&utm_medium=referral',
			title: 'TRICARE, questions about doulas',
			checked: '2026-12-25'
		}
	]
});
