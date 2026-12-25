import { defineSearchPage } from '#lib/searchPage.js';

// Copy and the reason for each line: docs/copy/doula-medicaid-billing.md.
export default defineSearchPage({
	path: '/doula-medicaid-billing',
	related: ['/tools/medicaid-doula-fees', '/doula-reimbursement/new-york'],
	title: 'Medicaid billing software for doulas in New York',
	headline: "The baby is two months old, and Medicaid still hasn't paid you",
	description:
		"You'll start a New York Medicaid claim from the visits you've written down, and see if it was paid. DoulaCloud opens in January 2027, and Medicaid billing comes after.",
	updated: '2026-12-25',
	sources: [
		{
			url: 'https://www.emedny.org/ProviderManuals/AllProviders/PDFS/Information_for_All_Providers-General_Billing.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'New York State Medicaid, Information for All Providers: General Billing',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Fee_Schedule.xlsx?utm_source=doula.cloud&utm_medium=referral',
			title: 'Doula fee schedule',
			checked: '2026-12-10'
		},
		{
			url: 'https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Policy_Guidelines.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Doula Services Policy Manual',
			checked: '2026-12-10'
		},
		{
			url: 'https://www.health.ny.gov/health_care/medicaid/program/doula/enrollment.htm?utm_source=doula.cloud&utm_medium=referral',
			title: 'Doula Provider Enrollment and Billing Information',
			checked: '2026-12-25'
		}
	]
});
