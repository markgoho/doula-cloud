import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/doula-reimbursement/oregon',
	related: ['/doula-reimbursement', '/tools/medicaid-doula-fees'],
	title: 'Doula reimbursement in Oregon: who pays, and since when',
	description:
		'Oregon Medicaid has paid for a doula since 2014, now up to $2,365 a pregnancy when the state pays you directly. Private insurance has to pay too, since January 2026.',
	updated: '2026-12-25',
	sources: [
		{
			url: 'https://dfr.oregon.gov/laws-rules/Documents/Bulletins/bulletin2026-09.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Oregon Division of Financial Regulation Bulletin 2026-9',
			checked: '2026-12-25'
		},
		{
			url: 'https://olis.oregonlegislature.gov/liz/2025r1/Downloads/CommitteeMeetingDocument/300774?utm_source=doula.cloud&utm_medium=referral',
			title: 'Oregon Legislature, staff summary of Senate Bill 692, 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.oregon.gov/oha/EI/Documents/Doula%20Workforce%20Needs%20Assesment%20Full%20Report%202018.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Oregon statewide doula workforce needs assessment, 2018',
			checked: '2026-12-25'
		},
		{
			url: 'https://healthlaw.org/current-state-of-doula-medicaid-implementation-efforts-in-november-2022/?utm_source=doula.cloud&utm_medium=referral',
			title: 'National Health Law Program, doula Medicaid efforts, November 2022',
			checked: '2026-12-25'
		},
		{
			url: 'https://healthlaw.org/doula-medicaid-project-february-2024-state-roundup/?utm_source=doula.cloud&utm_medium=referral',
			title: 'National Health Law Program, doula Medicaid roundup, February 2024',
			checked: '2026-12-25'
		},
		{
			url: 'https://oregonperinatalcollaborative.org/wp-content/uploads/2025/11/Doula-Workforce-Analysis-Final-Report-2025.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Oregon Doula Workforce Analysis, October 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.oregon.gov/oha/HSD/OHP/Tools/Doula-Billing-Guide.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Oregon Health Plan doula billing guide, January 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://tricare.mil/FAQs/General/GEN_Doula?utm_source=doula.cloud&utm_medium=referral',
			title: 'TRICARE, questions about doulas',
			checked: '2026-12-25'
		}
	]
});
