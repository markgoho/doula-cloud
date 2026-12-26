import { defineSearchPage, sinceLaunch } from '#lib/searchPage.js';
import { counts } from './registers.js';

export default defineSearchPage({
	path: '/how-many-doulas',
	related: ['/doula-reimbursement/new-york', '/doula-legislation', '/tools/medicaid-doula-fees'],
	title: 'How many doulas and doula organizations are in the public registers',
	description:
		'A count of the doulas and doula organizations that the national provider register (NPPES) lists, by state, with the exact query, the date it was run and what the count leaves out.',
	updated: sinceLaunch(counts.ranOn),
	sources: [
		{
			url: 'https://npiregistry.cms.hhs.gov/api-page?utm_source=doula.cloud&utm_medium=referral',
			title: 'NPPES NPI Registry API',
			checked: counts.ranOn
		},
		{
			url: 'https://www.nucc.org/images/stories/CSV/nucc_taxonomy_261.csv?utm_source=doula.cloud&utm_medium=referral',
			title: 'NUCC Health Care Provider Taxonomy code set, version 26.1',
			checked: '2026-12-10'
		},
		{
			url: 'https://download.cms.gov/nppes/NPI_Files.html?utm_source=doula.cloud&utm_medium=referral',
			title: 'NPPES data dissemination, the monthly full file',
			checked: '2026-12-10'
		},
		{
			url: 'https://www.health.ny.gov/health_care/medicaid/program/doula/directory/directory.htm?utm_source=doula.cloud&utm_medium=referral',
			title: 'NYS Medicaid Fee-for-Service Doula Directory',
			checked: '2026-12-25'
		}
	]
});
