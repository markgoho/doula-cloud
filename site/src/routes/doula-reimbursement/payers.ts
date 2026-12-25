/**
 * What /doula-reimbursement says about each state beyond whether its Medicaid pays, which comes from
 * medicaidFeeStates.ts. Where each fact was read: docs/copy/doula-reimbursement.md.
 */

// The year each paying state's Medicaid started. `undefined` is a year no source settled, and the page says so.
export const MEDICAID_SINCE: Record<string, number | undefined> = {
	AZ: 2024,
	AR: 2026,
	CA: 2023,
	CO: 2024,
	CT: 2025,
	DE: 2024,
	DC: 2022,
	IL: 2024,
	KS: 2024,
	LA: 2026,
	MD: 2022,
	MA: 2023,
	MI: 2023,
	MN: undefined,
	MO: 2024,
	MT: 2026,
	NV: 2022,
	NH: 2025,
	NJ: 2021,
	NM: 2024,
	NY: 2024,
	OH: 2024,
	OK: 2023,
	OR: 2014,
	PA: 2025,
	RI: 2021,
	SD: 2025,
	UT: 2026,
	VA: 2022,
	WA: 2025
};

export interface InsuranceLaw {
	code: string;
	since: number;
	// Who it reaches, when that isn't every plan the state regulates: a phrase for the table.
	reach?: string;
	// What the law makes a plan pay for, and what a doula needs.
	text: string;
	url: string;
}

// A state with a law that isn't clearly one a plan has to follow today: what its row says instead.
export const UNSETTLED_LAWS: Record<string, string> = {
	AR: 'Not confirmed',
	VA: 'No, a 2024 bill never took effect'
};

const UTM = 'utm_source=doula.cloud&utm_medium=referral';

// The states whose law makes private insurance pay, oldest first.
export const INSURANCE_LAWS: InsuranceLaw[] = [
	{
		code: 'RI',
		since: 2022,
		text: 'Plans that start or renew on or after July 1, 2022 have to cover a doula. The law sets no dollar amount.',
		url: `https://webserver.rilegislature.gov/Statutes/TITLE27/27-18/27-18-87.htm?${UTM}`
	},
	{
		code: 'LA',
		since: 2024,
		text: 'New plans had to cover a doula from January 1, 2024, and older ones by January 1, 2025. A plan can stop at $1,500 a pregnancy, and you have to be on the state\'s doula registry.',
		url: `https://legis.la.gov/Legis/ViewDocument.aspx?d=1332432&${UTM}`
	},
	{
		code: 'CO',
		since: 2025,
		reach: "large employers' plans",
		text: 'Plans that large employers buy from an insurance company, and that start or renew on or after July 1, 2025, have to cover what Colorado Medicaid covers. The rule for small employers\' plans, and plans people buy themselves, is narrower.',
		url: `https://content.leg.colorado.gov/sites/default/files/2024a_175_signed.pdf?${UTM}`
	},
	{
		code: 'DE',
		since: 2026,
		text: 'Since January 1, 2026, plans have to cover the birth and at least 3 visits before it and 3 after. You have to be certified by the Delaware Certification Board.',
		url: `https://insurance.delaware.gov/wp-content/uploads/sites/15/2024/11/Universally-Applicable-Bulletin-009-Revised.pdf?${UTM}`
	},
	{
		code: 'IL',
		since: 2026,
		text: 'Since January 1, 2026, plans have to cover a doula. A plan can stop at 16 home visits before the birth and 16 after, and at $8,000 of visits a pregnancy.',
		url: `https://www.ilga.gov/Legislation/publicacts/view/103-0720?${UTM}`
	},
	{
		code: 'OR',
		since: 2026,
		text: 'Plans that start or renew on or after January 1, 2026 have to cover the birth and at least 24 hours of care before or after it. A plan can stop at $3,760 a year, and you have to be on the state\'s registry.',
		url: `https://dfr.oregon.gov/laws-rules/Documents/Bulletins/bulletin2026-09.pdf?${UTM}`
	}
];
