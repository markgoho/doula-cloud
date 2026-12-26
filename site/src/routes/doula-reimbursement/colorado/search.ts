import { defineSearchPage } from '#lib/searchPage.js';

export default defineSearchPage({
	path: '/doula-reimbursement/colorado',
	related: ['/doula-reimbursement', '/tools/medicaid-doula-fees'],
	title: 'Doula reimbursement in Colorado: who pays, and since when',
	description:
		"Colorado Medicaid has paid doulas since July 2024, up to $1,470 a pregnancy. Large employers' insurance plans have to pay too. What changed each year.",
	updated: '2027-01-01',
	sources: [
		{
			url: 'https://content.leg.colorado.gov/sites/default/files/2024a_175_signed.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Colorado Senate Bill 24-175',
			checked: '2026-12-25'
		},
		{
			url: 'https://doi.colorado.gov/sites/doi/files/documents/DRAFT%20Proposed%20New%20Bulletin%20B-4.1XX%20Doula%20Coverage_0.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Colorado Division of Insurance, draft bulletin on doula coverage',
			checked: '2026-12-25'
		},
		{
			url: 'https://www.leg.colorado.gov/bills/sb23-288?utm_source=doula.cloud&utm_medium=referral',
			title: 'Colorado Senate Bill 23-288',
			checked: '2026-12-25'
		},
		{
			url: 'https://hcpf.colorado.gov/doula-manual?utm_source=doula.cloud&utm_medium=referral',
			title: 'Colorado Medicaid Doula Billing Manual',
			checked: '2026-12-25'
		},
		{
			url: 'https://coloradosun.com/2025/04/25/colorados-medicaid-program-now-covers-doula-services/?utm_source=doula.cloud&utm_medium=referral',
			title: 'The Colorado Sun, April 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://hcpf.colorado.gov/sites/g/files/lrnvjt4251/files/HCPF_DAC-June18-2025.pptx%20(1).pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Colorado Doula Advisory Committee slides, June 18, 2025',
			checked: '2026-12-25'
		},
		{
			url: 'https://hcpf.colorado.gov/sites/g/files/lrnvjt4251/files/Doula%20One%20Year%20Evaluation%20Results_FINAL.pdf?utm_source=doula.cloud&utm_medium=referral',
			title: 'Colorado Medicaid, doula benefit results from year 1, February 2026',
			checked: '2026-12-25'
		},
		{
			url: 'https://hcpf.colorado.gov/sites/g/files/lrnvjt4251/files/01_CO_Fee%20Schedule_Health%20First%20Colorado_07012026%20v1.7.xlsx?utm_source=doula.cloud&utm_medium=referral',
			title: 'Colorado Medicaid fee schedule, July 2026',
			checked: '2026-12-25'
		},
		{
			url: 'https://tricare.mil/FAQs/General/GEN_Doula?utm_source=doula.cloud&utm_medium=referral',
			title: 'TRICARE, questions about doulas',
			checked: '2026-12-25'
		}
	]
});
