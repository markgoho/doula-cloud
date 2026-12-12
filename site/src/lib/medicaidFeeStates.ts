import { checkStates, type StateFees } from '#lib/medicaidFees.js';

/**
 * Each state's figures (#3326), read from the state's own fee schedule, provider manual, bulletin
 * or State Plan Amendment. docs/research/medicaid-doula-fees.md records the line each figure is
 * read from. New York's are #3086's, unchanged.
 */

const UTM = 'utm_source=doula.cloud&utm_medium=referral';

function source(url: string, title: string, checked: string): { url: string; title: string; checked: string } {
	const parsed = new URL(url);
	parsed.searchParams.set('utm_source', 'doula.cloud');
	parsed.searchParams.set('utm_medium', 'referral');
	return { url: parsed.href, title, checked };
}

const NEW_YORK: StateFees = {
	code: 'NY',
	status: 'fee-schedule',
	intro: [
		'New York Medicaid pays for up to 8 perinatal visits and 1 birth in each pregnancy. The rate is higher in New York City than in the rest of the state.'
	],
	notice:
		'These are the fee-for-service rates, which the state pays directly. Since April 1, 2025, a client in a Medicaid managed care plan is billed to the plan instead. The plan pays whatever rate is in its contract with you, so that rate may be different.',
	regions: [
		{ id: 'nyc', label: 'New York City' },
		{ id: 'rest-of-state', label: 'Rest of State' }
	],
	services: [
		{
			id: 'perinatal',
			label: 'Perinatal visit',
			code: 'T1032',
			detail: 'Up to 8 in a pregnancy. Each one is 30 minutes or more, in person or by telehealth.',
			unit: 'visit',
			units: 'visits',
			countLabel: 'Perinatal visits',
			countHint: 'Prenatal or postpartum',
			max: 8,
			cents: { nyc: 9375, 'rest-of-state': 8437 }
		},
		{
			id: 'birth',
			label: 'Birth',
			code: 'T1033',
			detail: "You're there in person. 1 in a pregnancy.",
			unit: 'birth',
			units: 'births',
			max: 1,
			cents: { nyc: 75_000, 'rest-of-state': 67_500 }
		}
	],
	effectiveDate: 'March 1, 2024',
	sections: [
		{
			heading: 'Which counties are New York City',
			paragraphs: [
				"New York City means the five boroughs, which are the Bronx, Brooklyn (Kings County), Manhattan (New York County), Queens and Staten Island (Richmond County). The state's overview of the benefit sets the New York City rate for those and the Rest of State rate for everywhere else in the state.",
				"The claim form for doulas has no place for the address where you saw a client, so the rate doesn't depend on where the visit happens. That leaves your address on file with Medicaid or the client's county, and nothing the state publishes says which one. Ask eMedNY, New York's Medicaid billing site, before you count on the New York City rate."
			]
		}
	],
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
	],
	updated: '2026-12-10'
};

export const STATE_FEES: StateFees[] = checkStates([NEW_YORK]);

export { source };
