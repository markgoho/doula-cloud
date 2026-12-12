import { defineSearchPage } from '#lib/searchPage.js';

const UTM = 'utm_source=doula.cloud&utm_medium=referral';

export default defineSearchPage({
	path: '/tools/ny-medicaid-doula-fees',
	related: ['/doula-legislation', '/how-many-doulas'],
	title: 'How much New York Medicaid pays a doula',
	description:
		"Add up what New York Medicaid's fee-for-service schedule pays a doula for perinatal visits and a birth, in New York City and the rest of the state. You can use it without signing up.",
	updated: '2026-12-10',
	sources: [
		{
			url: `https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Fee_Schedule.xlsx?${UTM}`,
			title: 'Doula fee schedule',
			checked: '2026-12-10'
		},
		{
			url: `https://www.emedny.org/ProviderManuals/DOULA/PDFS/Doula_Policy_Guidelines.pdf?${UTM}`,
			title: 'Doula Services Policy Manual',
			checked: '2026-12-10'
		},
		{
			url: `https://healthweb-back.health.ny.gov/health_care/medicaid/program/doula/docs/2024/benefit_overview.pdf?${UTM}`,
			title: 'NYS Medicaid Benefit for Doula Services',
			checked: '2026-12-10'
		},
		{
			url: `https://nyc-laws.readthedocs.io/en/latest/nycadmincode/t02/c02/?${UTM}`,
			title: 'New York City Administrative Code, section 2-202, Division into boroughs',
			checked: '2026-12-10'
		},
		{
			url: `https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Billing_Guidelines.pdf?${UTM}`,
			title: 'Doula Services Professional Billing Guidelines',
			checked: '2026-12-10'
		}
	]
});
