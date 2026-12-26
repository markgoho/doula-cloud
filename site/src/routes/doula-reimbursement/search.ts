import { defineSearchPage, sinceLaunch } from '#lib/searchPage.js';

const UTM = 'utm_source=doula.cloud&utm_medium=referral';
const checked = '2026-12-25';

// Kept to its own words, like /tools/medicaid-doula-fees: the page index imports this everywhere, so
// it never imports the states' figures.
export default defineSearchPage({
	path: '/doula-reimbursement',
	related: ['/tools/medicaid-doula-fees', '/how-many-doulas'],
	title: 'Doula reimbursement by state: who pays for a doula',
	description:
		'See if Medicaid pays for a doula in your state, since when and how much, and which states make private insurance pay. Covers all 50 states and Washington, DC, plus TRICARE.',
	updated: sinceLaunch(checked),
	sources: [
		{
			url: `https://webserver.rilegislature.gov/Statutes/TITLE27/27-18/27-18-87.htm?${UTM}`,
			title: 'Rhode Island General Laws 27-18-87, perinatal doula services',
			checked
		},
		{
			url: `https://legis.la.gov/Legis/ViewDocument.aspx?d=1332432&${UTM}`,
			title: 'Louisiana Act 270 of 2023',
			checked
		},
		{
			url: `https://content.leg.colorado.gov/sites/default/files/2024a_175_signed.pdf?${UTM}`,
			title: 'Colorado Senate Bill 24-175',
			checked
		},
		{
			url: `https://insurance.delaware.gov/wp-content/uploads/sites/15/2024/11/Universally-Applicable-Bulletin-009-Revised.pdf?${UTM}`,
			title: 'Delaware Department of Insurance, laws enacted in 2024',
			checked
		},
		{
			url: `https://www.ilga.gov/Legislation/publicacts/view/103-0720?${UTM}`,
			title: 'Illinois Public Act 103-0720',
			checked
		},
		{
			url: `https://dfr.oregon.gov/laws-rules/Documents/Bulletins/bulletin2026-09.pdf?${UTM}`,
			title: 'Oregon Division of Financial Regulation Bulletin 2026-9, coverage of doula services',
			checked
		},
		{
			url: `https://healthlaw.org/private-insurance-coverage-of-doula-care-spring-2024-state-of-the-states/?${UTM}`,
			title: 'National Health Law Program, private insurance coverage of doula care, 2025',
			checked
		},
		{
			url: `https://tricare.mil/FAQs/General/GEN_Doula?${UTM}`,
			title: 'TRICARE, questions about doulas',
			checked
		}
	]
});
