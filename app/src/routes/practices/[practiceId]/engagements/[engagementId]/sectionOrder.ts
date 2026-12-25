/*
 * What a Client's page holds, and where (ADR-0089). The tabs are the same
 * seven, in the same order, whatever the care: a page whose parts move is
 * learned again every time. A section with no tab of its own stands in the
 * tab it belongs to, or on Summary, or is a page under Summary.
 */

/**
The tabs after Summary, each named for the section that leads it.
*/
export const TAB_HEADINGS = ['Visits', 'Care Plan', 'Birth Plan', 'Messages', 'Contract', 'Invoices'] as const;

type TabHeading = (typeof TAB_HEADINGS)[number];

export const SECTION_HEADINGS = [
	'On call',
	...TAB_HEADINGS,
	'Hours',
	'Payer',
	'Superbills',
	'Claims',
	'Birth outcome',
	'Kind of care',
	'Offers',
	'Doula fees',
	'Doulas',
	'Details',
	'Care',
	'Other care',
	'About',
	'Activity'
] as const;

export type SectionHeading = (typeof SECTION_HEADINGS)[number];

/**
A section whose state a row or a tab says in a few words. What stands on Summary itself needs no line of its own.
*/
export type LineHeading = Exclude<SectionHeading, 'Doulas' | 'Details' | 'Care' | 'Other care' | 'About'>;

/**
What leads Summary while something waits for an answer, and is not drawn otherwise.
*/
export const WAITING_HEADINGS = ['Held records', 'Visit requests', 'No Doula', 'Nobody on call'] as const;

export type WaitingHeading = (typeof WAITING_HEADINGS)[number];

const TAB_OF: Partial<Record<SectionHeading, TabHeading>> = {
	Hours: 'Visits',
	Payer: 'Invoices',
	Superbills: 'Invoices',
	Claims: 'Invoices'
};

/**
The tab a section stands in, or undefined for one that is on Summary or a page under it.
*/
export function tabOf(heading: SectionHeading): TabHeading | undefined {
	return TAB_HEADINGS.find((tab) => tab === heading) ?? TAB_OF[heading];
}

export interface RecordHeadingsInput {
	isOnCallShown: boolean;
	/**
	The signed Contract holds postpartum hours (#4283).
	*/
	hasHours: boolean;
	/**
	Offers, Doula fees and Superbills are an Owner's or an Admin's.
	*/
	isOffersVisible: boolean;
	isDoulaFeesVisible: boolean;
	isSuperbillsVisible: boolean;
	/**
	Claims are an Owner's, an Admin's, or a Doula's on the Visits they rendered.
	*/
	isClaimsVisible: boolean;
}

/**
The care's own sections this reader has, in the order the page draws them.
*/
export function recordHeadings(input: RecordHeadingsInput): LineHeading[] {
	return [
		...(input.isOnCallShown ? ['On call' as const] : []),
		'Visits',
		...(input.hasHours ? ['Hours' as const] : []),
		'Care Plan',
		'Birth Plan',
		'Messages',
		'Contract',
		'Invoices',
		'Payer',
		...(input.isSuperbillsVisible ? ['Superbills' as const] : []),
		...(input.isClaimsVisible ? ['Claims' as const] : []),
		'Birth outcome',
		'Kind of care',
		...(input.isOffersVisible ? ['Offers' as const] : []),
		...(input.isDoulaFeesVisible ? ['Doula fees' as const] : [])
	];
}
