import { ONE_REGION, type FeeSection, type Region } from '#lib/medicaidFees.js';

/**
 * What each state's page says (#3326): the sentences, the labels and the captions, read aloud under
 * ADR-0068. The facts under them (codes, rates, limits, sources and the date each was read) are in
 * payerRates.json (ADR-0074), and medicaidFeeStates.ts joins the two by state and service id.
 */

export interface ServiceCopy {
	label: string;
	detail?: string;
	unit: string;
	units: string;
	countLabel?: string;
	countHint?: string;
	isCounted?: boolean;
}

export interface StateCopy {
	code: string;
	intro: string[];
	notice?: string;
	regions: Region[];
	services?: Record<string, ServiceCopy>;
	poolUnits?: string;
	hasCalculator?: boolean;
	maximumLabel?: string;
	caption?: string;
	sections?: FeeSection[];
	findLegislator?: { url: string; name: string };
}

function legislature(url: string, name: string): { url: string; name: string } {
	const parsed = new URL(url);
	parsed.searchParams.set('utm_source', 'doula.cloud');
	parsed.searchParams.set('utm_medium', 'referral');
	return { url: parsed.href, name };
}

const NOT_SETTLED =
	"I couldn't settle from the state's own documents whether Medicaid here pays doulas, so this page doesn't say yet.";

export const STATE_COPY: StateCopy[] = [
	{ code: 'AK', intro: [NOT_SETTLED], regions: ONE_REGION },
	{
		code: 'AL',
		intro: [
			"Alabama Medicaid doesn't pay doulas yet. The agency says its next step under the federal Transforming Maternal Health model is a State Plan Amendment to cover doula services."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://alaleg.gov/find-your-legislators', 'the Alabama Legislature')
	},
	{
		code: 'AR',
		intro: [
			'Arkansas Medicaid pays certified community-based doulas for services on or after March 1, 2026. Its fee schedule prices the birth by how the baby is born.',
			"The schedule doesn't list a visit rate or visit limits, so this page has no visits and no calculator. Ask Arkansas Medicaid before you count on a visit rate."
		],
		regions: ONE_REGION,
		services: {
			vaginal: { label: 'Birth, vaginal delivery', unit: 'birth', units: 'births' },
			cesarean: { label: 'Birth, cesarean delivery', unit: 'birth', units: 'births' },
			vbac: { label: 'Birth, vaginal delivery after a previous cesarean', unit: 'birth', units: 'births' },
			'cesarean-after-trial': {
				label: 'Birth, cesarean after trying a vaginal delivery after a previous cesarean',
				unit: 'birth',
				units: 'births'
			}
		},
		hasCalculator: false,
		caption: 'Supportive Maternal Care fee schedule, as run on August 27, 2026'
	},
	{
		code: 'AZ',
		intro: [
			'AHCCCS, Arizona Medicaid, has paid certified doulas since October 1, 2024. Time before and after the birth is paid in 15-minute units, and the birth is a flat rate for the day.'
		],
		regions: ONE_REGION,
		services: {
			support: {
				label: 'Doula support, per 15 minutes',
				detail: 'Before or after the birth, up to 2 hours at a time. More needs approval first.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			birth: {
				label: 'Birth, per day',
				detail: 'Once a day, and once every 9 months.',
				unit: 'birth',
				units: 'births'
			}
		},
		caption: 'Fee-for-service rates in effect since October 1, 2026'
	},
	{
		code: 'CA',
		intro: [
			"Medi-Cal, California's Medicaid program, pays doulas in fee-for-service and in its managed care plans, for visits before and after the birth, labor and delivery, and support after a miscarriage or abortion. You bill each code with the XP modifier.",
			"A recommendation from a licensed provider covers the first visit, 8 more visits, the birth and 2 long visits after it. A second recommendation covers up to 9 more visits after the birth. You bill only one of the birth, miscarriage or abortion codes, so there's no calculator here."
		],
		regions: ONE_REGION,
		services: {
			initial: { label: 'First visit, 90 minutes', unit: 'visit', units: 'visits' },
			visit: { label: 'Visit before or after the birth', detail: 'Up to 8.', unit: 'visit', units: 'visits' },
			vaginal: { label: 'Birth, vaginal delivery', unit: 'birth', units: 'births' },
			vbac: { label: 'Birth, vaginal delivery after a previous cesarean', unit: 'birth', units: 'births' },
			cesarean: { label: 'Birth, cesarean delivery', unit: 'birth', units: 'births' },
			miscarriage: { label: 'Support during or after a miscarriage', unit: 'payment', units: 'payments' },
			abortion: { label: 'Support during or after an abortion', unit: 'payment', units: 'payments' },
			extended: { label: 'Long visit after the birth', detail: 'Up to 2.', unit: 'visit', units: 'visits' },
			additional: {
				label: 'More visits after the birth',
				detail: 'Up to 9, with a second recommendation.',
				unit: 'visit',
				units: 'visits'
			}
		},
		hasCalculator: false,
		caption: 'Fee-for-service rates for services on or after January 1, 2024'
	},
	{
		code: 'CO',
		intro: [
			'Health First Colorado, the state Medicaid program, pays for up to 3 hours of doula time before the birth, 3 hours after it, and the birth. Time is billed in 15-minute units.'
		],
		notice: "Colorado's Medicaid health plans don't include doula care, so the state pays these rates for every member, in any plan.",
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Before the birth, per 15 minutes',
				detail: 'Up to 12 units, 3 hours, in a pregnancy. In person or by telehealth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before the birth, in 15-minute units'
			},
			postpartum: {
				label: 'After the birth, per 15 minutes',
				detail: 'Up to 12 units, 3 hours, in a pregnancy. In person or by telehealth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time after the birth, in 15-minute units'
			},
			birth: {
				label: 'Birth',
				detail: 'In person, however long labor lasts. 1 in a pregnancy.',
				unit: 'birth',
				units: 'births'
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy (24 units and the birth)',
		caption: 'Fee-for-service rates in effect since July 1, 2026'
	},
	{
		code: 'CT',
		intro: [
			"HUSKY Health, Connecticut's Medicaid program, has paid certified doulas since January 1, 2025, for up to 4 visits before or after the birth, and the birth."
		],
		regions: ONE_REGION,
		services: {
			visit: {
				label: 'Perinatal visit',
				detail: 'Up to 4 before or after the birth. More visits need a medical reason.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Perinatal visits',
				countHint: 'Before or after the birth'
			},
			birth: { label: 'Birth', detail: 'A flat fee. 1 in a pregnancy.', unit: 'birth', units: 'births' }
		},
		maximumLabel: 'Most you can bill for one pregnancy (4 visits and the birth)',
		caption: 'Rates in effect since January 1, 2025'
	},
	{
		code: 'DC',
		intro: [
			'DC Medicaid pays for up to 12 doula visits across pregnancy, the birth and after it. Time after the birth is paid in 15-minute units. The rates are set for each calendar year.'
		],
		notice: "These are the 2026 rates. The 2027 rates weren't posted when this page was checked.",
		regions: ONE_REGION,
		services: {
			visit: {
				label: 'Perinatal visit',
				detail: 'Paid as one visit however long it lasts. Up to 12 visits in all.',
				unit: 'visit',
				units: 'visits'
			},
			birth: {
				label: 'Birth',
				detail: 'The code depends on how the baby is born. The rate is the same.',
				unit: 'birth',
				units: 'births'
			},
			postpartum: {
				label: 'After the birth, per 15 minutes',
				detail: 'Up to 24 units, 6 hours, in one visit.',
				unit: 'unit',
				units: 'units'
			},
			incentive: {
				label: 'Incentive payment',
				detail: 'When your client also sees an obstetric doctor 7 to 84 days after the birth.',
				unit: 'payment',
				units: 'payments'
			}
		},
		hasCalculator: false,
		caption: 'Rates for January 1 through December 31, 2026'
	},
	{
		code: 'DE',
		intro: [
			'Delaware Medicaid has paid for doula care since January 1, 2024: up to 3 visits before the birth, the birth, and up to 3 visits after, with more after the birth when a clinician recommends them. Visits are paid in 15-minute units, up to 6 units a visit, and the birth is a flat rate. You get an extra payment for doing all 3 visits before, the birth, and all 3 after for the same client.',
			"None of the fee schedules Delaware posts lists a doula rate. These are the rates two of the state's Medicaid plans, AmeriHealth Caritas Delaware and Delaware First Health, say they pay. Both print the same amounts. Ask the client's plan before you count on them. The codes here are Delaware First Health's, and the other plan's may differ."
		],
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Visits before the birth, per 15 minutes',
				detail: 'Up to 3 visits of 6 units each.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Visits before the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			birth: { label: 'Labor and delivery', detail: '1 in a pregnancy.', unit: 'birth', units: 'births' },
			postpartum: {
				label: 'Visits after the birth, per 15 minutes',
				detail: 'Up to 3 visits of 6 units each.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Visits after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			incentive: {
				label: 'Payment for the full set',
				detail: 'When you do all 3 visits before, the birth, and all 3 after.',
				unit: 'payment',
				units: 'payments'
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: "Rates two of Delaware's Medicaid plans publish"
	},
	{
		code: 'FL',
		intro: [
			"Florida Medicaid doesn't pay doulas itself. Its contract with the Medicaid managed care plans lets a plan offer doula care as an extra benefit, at a rate the plan sets, so ask the client's plan."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://www.flsenate.gov/Senators/Find', 'the Florida Senate')
	},
	{
		code: 'GA',
		intro: [
			"Georgia Medicaid doesn't pay doulas. A State Auditor's fiscal note from January 2026 says Georgia doesn't license doulas, which Medicaid payment needs, and that the state plan would have to change."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://www.legis.ga.gov/members/find-my-legislator', 'the Georgia General Assembly')
	},
	{ code: 'HI', intro: [NOT_SETTLED], regions: ONE_REGION },
	{
		code: 'IA',
		intro: [
			"Iowa Medicaid doesn't pay doulas. Senate File 132, introduced in 2025, would have the state's health department cover doula care and set a rate."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://www.legis.iowa.gov/legislators/find', 'the Iowa Legislature')
	},
	{ code: 'ID', intro: [NOT_SETTLED], regions: ONE_REGION },
	{
		code: 'IL',
		intro: [
			'Illinois Medicaid pays doulas the same rates statewide. Time before and after the birth is paid in 15-minute units, with a daily limit and no limit for the pregnancy. The birth, going with your client to a postpartum visit and the first newborn visit are flat rates.'
		],
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Prenatal education, per 15 minutes',
				detail: 'Up to 8 units, 2 hours, a day. Telehealth allowed.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before the birth, in 15-minute units'
			},
			'prenatal-group': {
				label: 'Prenatal education in a group, per 15 minutes, for each client',
				detail: 'Up to 8 units, 2 hours, a day.',
				unit: 'unit',
				units: 'units',
				isCounted: false
			},
			birth: {
				label: 'Labor and delivery support',
				detail: 'The code depends on how the baby is born. The rate is the same.',
				unit: 'birth',
				units: 'births'
			},
			postpartum: {
				label: 'Postpartum education, advocacy and connection to resources, per 15 minutes',
				detail: 'Up to 16 units, 4 hours, a day. Telehealth allowed.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time after the birth, in 15-minute units'
			},
			'postpartum-group': {
				label: 'Postpartum education in a group, per 15 minutes, for each client',
				detail: 'Up to 8 units, 2 hours, a day.',
				unit: 'unit',
				units: 'units',
				isCounted: false
			},
			'postpartum-visit': {
				label: 'Going with your client to a postpartum visit',
				detail: 'Up to 2 in a pregnancy, one within 26 days of the birth and one 27 to 89 days after.',
				unit: 'postpartum visit',
				units: 'postpartum visits',
				countLabel: 'Postpartum visits you went to'
			},
			'newborn-visit': {
				label: 'Going with your client to the first newborn visit',
				detail: 'Within 2 weeks of the birth. 1 in a pregnancy.',
				unit: 'newborn visit',
				units: 'newborn visits'
			},
			loss: {
				label: 'Support during or after a miscarriage or abortion, per 15 minutes',
				detail: 'Up to 8 units, 2 hours, a day.',
				unit: 'unit',
				units: 'units',
				isCounted: false
			}
		},
		caption: 'Statewide rates on the fee schedule effective May 1, 2026'
	},
	{
		code: 'IN',
		intro: [
			"Indiana Medicaid doesn't pay doulas. Its professional fee schedule lists both doula codes, T1032 and T1033, as not covered, at $0."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://iga.in.gov/legislative/find-legislators', 'the Indiana General Assembly')
	},
	{
		code: 'KS',
		intro: [
			'KanCare, Kansas Medicaid, has paid doulas since July 1, 2024, from conception through a year after the birth. Visits are paid in 15-minute units, and the birth is a flat rate.',
			'These are the rates in the bulletin that started the benefit, from May 2024. The bulletin says rates can change, so check with the Kansas Medical Assistance Program before you count on them.'
		],
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Before the birth, per 15 minutes',
				detail: 'Up to 28 units, which is 7 hours.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			birth: { label: 'Labor and delivery', detail: 'Once in 280 days.', unit: 'birth', units: 'births' },
			postpartum: {
				label: 'After the birth, per 15 minutes',
				detail: 'Up to 25 units, which is 6 hours and 15 minutes.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in KMAP General Bulletin 24099, May 2024'
	},
	{
		code: 'KY',
		intro: [
			"Kentucky Medicaid doesn't pay doulas. Some of its managed care plans offer doula care as an extra, so ask the client's plan."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://apps.legislature.ky.gov/findyourlegislator/findyourlegislator.html', 'the Kentucky General Assembly')
	},
	{
		code: 'LA',
		intro: [
			'Louisiana Medicaid pays doulas for services on or after January 20, 2026, and its managed care plans since January 1, 2026: up to 5 visits before the birth and 3 after, each up to 90 minutes, and the birth.'
		],
		regions: ONE_REGION,
		services: {
			visit: {
				label: 'Visit before or after the birth',
				detail: 'Up to 8, each up to 90 minutes.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits',
				countHint: 'Up to 5 before the birth and 3 after'
			},
			birth: { label: 'Labor and delivery', detail: '1 in a pregnancy.', unit: 'birth', units: 'births' }
		},
		maximumLabel: 'Most you can bill for one pregnancy (8 visits and the birth)',
		caption: 'Fee-for-service rates on the Professional Services fee schedule for July 1, 2026'
	},
	{
		code: 'MA',
		intro: [
			'MassHealth has paid doulas since December 8, 2023. A visit pays by its length, and the birth is a flat rate. Visits pay no more than $800 in all for a pregnancy and the year after, unless MassHealth approves more first.',
			'Because the limit is in dollars, not visits, this page has no calculator.'
		],
		regions: ONE_REGION,
		services: {
			visit: { label: 'Perinatal visit, up to 60 minutes', unit: 'visit', units: 'visits' },
			'long-visit': { label: 'Perinatal visit, 61 to 90 minutes', unit: 'visit', units: 'visits' },
			birth: { label: 'Labor and delivery support', unit: 'birth', units: 'births' }
		},
		hasCalculator: false,
		caption: 'Rates in effect since December 8, 2023'
	},
	{
		code: 'MD',
		intro: [
			'Maryland Medicaid pays for up to 8 doula visits before and after the birth, and the birth. Each visit is 60 minutes, billed as four 15-minute units, and a visit after the birth pays more.'
		],
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Before the birth, per 15 minutes',
				detail: '4 units in a visit. In person or by telehealth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before the birth, in 15-minute units',
				countHint: '4 units is a visit'
			},
			postpartum: {
				label: 'After the birth, per 15 minutes',
				detail: '4 units in a visit. In person or by telehealth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time after the birth, in 15-minute units',
				countHint: '4 units is a visit'
			},
			birth: {
				label: 'Birth',
				detail: 'A flat rate, in person. 1 in a pregnancy.',
				unit: 'birth',
				units: 'births'
			}
		},
		poolUnits: 'units (8 visits)',
		maximumLabel: 'Most you can bill for one pregnancy (8 visits and the birth)',
		caption: 'Rates in effect since July 1, 2023'
	},
	{
		code: 'ME',
		intro: [
			'A 2025 Maine law (LD 1523) tells MaineCare to develop doula coverage, with payment planned to start January 1, 2028, if the money is there. MaineCare began setting the rate in December 2025.'
		],
		regions: ONE_REGION
	},
	{
		code: 'MI',
		intro: [
			'Michigan Medicaid pays for up to 12 doula visits before and after the birth, and the birth. From January 1, 2027, it also pays for labor and delivery support at a home birth.'
		],
		regions: ONE_REGION,
		services: {
			visit: {
				label: 'Prenatal or postpartum visit',
				detail: 'At least 20 minutes, 1 a day. Up to 12 before and after the birth combined, and 6 more with approval.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits',
				countHint: 'Before or after the birth'
			},
			birth: { label: 'Labor and delivery support', detail: '1 in a pregnancy.', unit: 'birth', units: 'births' }
		},
		maximumLabel: 'Most you can bill for one pregnancy (12 visits and the birth)',
		caption: 'Rates in effect since October 1, 2024'
	},
	{
		code: 'MN',
		intro: [
			'Minnesota law sets what Medicaid pays a certified doula: a rate for each visit before or after the birth, and a rate for the birth. Medicaid pays for up to 18 sessions in a pregnancy, the birth included, without approval first. More needs approval first.'
		],
		regions: ONE_REGION,
		services: {
			visit: {
				label: 'Prenatal or postpartum visit',
				detail: 'Before or after the birth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits',
				countHint: 'Before or after the birth'
			},
			birth: { label: 'Birth', detail: 'Attending and supporting the birth.', unit: 'birth', units: 'births' }
		},
		maximumLabel: 'Most you can bill for one pregnancy without approval first (17 visits and the birth)',
		caption: 'Rates set by Minnesota Statutes, section 256B.758, since January 1, 2024'
	},
	{
		code: 'MO',
		intro: [
			'MO HealthNet, Missouri Medicaid, has paid doulas since October 1, 2024: 6 sessions before and after the birth, 2 lactation sessions, up to 10 contacts helping your client find services, and the birth. Since December 15, 2025, a cesarean birth pays the same as a vaginal one.'
		],
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Prenatal session',
				detail: '60 minutes or more. 6 sessions in all, before and after the birth.',
				unit: 'session',
				units: 'sessions',
				countLabel: 'Prenatal sessions'
			},
			postpartum: {
				label: 'Postpartum session',
				detail: '60 minutes or more. 6 sessions in all, before and after the birth.',
				unit: 'session',
				units: 'sessions',
				countLabel: 'Postpartum sessions'
			},
			lactation: {
				label: 'Lactation education and support session',
				detail: '30 minutes or more. Up to 2.',
				unit: 'session',
				units: 'sessions',
				countLabel: 'Lactation sessions'
			},
			navigation: {
				label: 'Community navigation',
				detail: '15 minutes or more, in person or by phone. Up to 10.',
				unit: 'contact',
				units: 'contacts',
				countLabel: 'Community navigation contacts'
			},
			birth: {
				label: 'Labor and delivery, the first 24 hours',
				detail: '1 in a pregnancy.',
				unit: 'birth',
				units: 'births'
			},
			'long-labor': {
				label: 'Labor and delivery past 24 hours, per 15 minutes',
				detail: 'Up to 95 units, 23 hours 45 minutes.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Labor past 24 hours, in 15-minute units'
			}
		},
		poolUnits: 'sessions',
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in effect since October 1, 2024'
	},
	{
		code: 'MS',
		intro: [
			"Mississippi Medicaid doesn't pay doulas. A November 2026 news report says the Division of Medicaid wouldn't say whether it will use a federal grant that requires paying doulas by the end of 2027."
		],
		regions: ONE_REGION
	},
	{
		code: 'MT',
		intro: [
			'Montana Medicaid has paid licensed doulas since July 1, 2026: 6 visits before the birth and 2 after, each up to 90 minutes, billed in 15-minute units, and the birth.'
		],
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Before the birth, per 15 minutes',
				detail: '6 visits in 12 months, each up to 90 minutes, 6 units.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before the birth, in 15-minute units'
			},
			postpartum: {
				label: 'After the birth, per 15 minutes',
				detail: '2 visits in 12 months, each up to 90 minutes, 6 units.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time after the birth, in 15-minute units'
			},
			birth: { label: 'Labor and delivery, per day', detail: '1 in 12 months.', unit: 'birth', units: 'births' }
		},
		maximumLabel: 'Most you can bill for one pregnancy (48 units and the birth)',
		caption: 'Rates in effect since July 1, 2026'
	},
	{
		code: 'NC',
		intro: [
			"North Carolina Medicaid doesn't pay doulas. Senate Bill 463, filed in 2025, would have it cover doula care."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://www.ncleg.gov/FindYourLegislators', 'the North Carolina General Assembly')
	},
	{
		code: 'ND',
		intro: [
			"North Dakota Medicaid doesn't pay doulas. House Bill 1464, which would have paid for doula care after the birth, passed the House in 2025 and failed in the Senate on April 4, 2025."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://ndlegis.gov/contact-my-legislators', 'the North Dakota Legislative Assembly')
	},
	{
		code: 'NE',
		intro: [
			'A 2026 Nebraska law (LB 958) has the Department of Health and Human Services pay for doula care no later than January 1, 2029, at rates the department sets. A work group plans how, with its plan due January 1, 2027.'
		],
		regions: ONE_REGION
	},
	{
		code: 'NH',
		intro: [
			'New Hampshire Medicaid pays certified doulas for services from October 1, 2025: up to 8 visits in a pregnancy, before or after the birth, paid in 15-minute units, and a flat rate for the birth. Both need approval first.'
		],
		regions: ONE_REGION,
		services: {
			support: {
				label: 'Doula support, per 15 minutes',
				detail: 'Before or after the birth. Up to 32 units, which is 8 hours.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			birth: { label: 'Birth, per day', detail: '1 in a pregnancy.', unit: 'birth', units: 'births' }
		},
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in effect since October 1, 2025'
	},
	{
		code: 'NJ',
		intro: [
			'NJ FamilyCare has paid community doulas since 2021: up to 8 visits before or after the birth and the birth, or 12 visits for a client 19 or younger, through 180 days after the birth. Visits are paid in 15-minute units: up to 6 units for the first visit before the birth, and up to 4 for every other visit.',
			'That comes to at most $1,065 for 8 visits and the birth, or $1,331 for 12 visits and the birth, plus the $100 payment after the birth in the table.'
		],
		regions: ONE_REGION,
		services: {
			'first-prenatal': {
				label: 'First visit before the birth, per 15 minutes',
				detail: 'Up to 6 units, 90 minutes.',
				unit: '15-minute unit',
				units: '15-minute units'
			},
			prenatal: {
				label: 'Any other visit before the birth, per 15 minutes',
				detail: 'Up to 4 units, an hour, a visit.',
				unit: '15-minute unit',
				units: '15-minute units'
			},
			postpartum: {
				label: 'Visit after the birth, per 15 minutes',
				detail: 'Up to 4 units, an hour, a visit.',
				unit: '15-minute unit',
				units: '15-minute units'
			},
			'enhanced-prenatal': {
				label: 'Extra visit before the birth, per 15 minutes',
				detail: 'The 9th to 12th visits in all, for a client 19 or younger. Up to 4 units, an hour, a visit.',
				unit: '15-minute unit',
				units: '15-minute units'
			},
			'enhanced-postpartum': {
				label: 'Extra visit after the birth, per 15 minutes',
				detail: 'The 9th to 12th visits in all, for a client 19 or younger. Up to 4 units, an hour, a visit.',
				unit: '15-minute unit',
				units: '15-minute units'
			},
			birth: { label: 'Birth', detail: 'The code depends on how the baby is born. The rate is the same.', unit: 'birth', units: 'births' },
			incentive: {
				label: 'Payment after the birth',
				detail: 'When you do a visit after the birth and the client sees an obstetric clinician after it.',
				unit: 'payment',
				units: 'payments'
			}
		},
		hasCalculator: false,
		caption: 'Fee-for-service rates in effect since July 1, 2022'
	},
	{
		code: 'NM',
		intro: [
			"New Mexico Medicaid has paid doulas since October 1, 2024. It pays for time before and after the birth in 15-minute units, up to 8 units a day and 36 a calendar year, and a flat rate for the birth. More time needs a reason it's medically necessary."
		],
		regions: ONE_REGION,
		services: {
			support: {
				label: 'Doula support, per 15 minutes',
				detail: 'Before or after the birth. Up to 8 units a day and 36 a calendar year.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			birth: {
				label: 'Labor and delivery',
				detail: 'Billed after the birth. 1 in a pregnancy.',
				unit: 'birth',
				units: 'births'
			},
			counseling: {
				label: 'Counseling, per 15 minutes',
				detail: 'Before a pregnancy, or after a loss or a termination, apart from birth care. The same limits.',
				unit: '15-minute unit',
				units: '15-minute units',
				isCounted: false
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy in a calendar year',
		caption: 'Rates in effect since January 1, 2026'
	},
	{
		code: 'NV',
		intro: [
			'Nevada Medicaid has paid doulas since April 1, 2022: 4 visits before or up to 90 days after the birth, up to 2 more after certain care, and the birth. Rates are 10% higher for a client who lives outside urban Clark and Washoe counties.'
		],
		regions: [
			{ id: 'urban', label: 'Urban Clark and Washoe counties' },
			{ id: 'rest-of-state', label: 'Rest of Nevada' }
		],
		services: {
			visit: {
				label: 'Visit',
				detail: 'Before the birth or up to 90 days after it. Up to 4, 1 a day. 1 more after 2 prenatal visits with a clinician, and 1 more after a dental visit while pregnant.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits',
				countHint: 'Before or after the birth'
			},
			birth: {
				label: 'Labor and delivery',
				detail: 'Billed with the code for how the baby is born.',
				unit: 'birth',
				units: 'births'
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy (4 visits and the birth)',
		caption: 'Rates in effect since October 1, 2023, 10% higher for a client living outside urban Clark and Washoe counties'
	},
	{
		code: 'NY',
		intro: [
			'New York Medicaid pays for up to 8 perinatal visits and 1 birth in each pregnancy. The rate is higher in New York City than in the rest of the state.'
		],
		notice: 'These are the fee-for-service rates, which the state pays directly. Since April 1, 2025, a client in a Medicaid managed care plan is billed to the plan instead. The plan pays whatever rate is in its contract with you, so that rate may be different.',
		regions: [{ id: 'nyc', label: 'New York City' }, { id: 'rest-of-state', label: 'Rest of State' }],
		services: {
			perinatal: {
				label: 'Perinatal visit',
				detail: 'Up to 8 in a pregnancy. Each one is 30 minutes or more, in person or by telehealth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Perinatal visits',
				countHint: 'Prenatal or postpartum'
			},
			birth: {
				label: 'Birth',
				detail: "You're there in person. 1 in a pregnancy.",
				unit: 'birth',
				units: 'births'
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy (8 visits and the birth)',
		caption: 'Fee-for-service rates in effect since March 1, 2024',
		sections: [
			{
				heading: 'Which counties are New York City',
				paragraphs: [
					"New York City means the five boroughs, which are the Bronx, Brooklyn (Kings County), Manhattan (New York County), Queens and Staten Island (Richmond County). The state's overview of the benefit sets the New York City rate for those and the Rest of State rate for everywhere else in the state.",
					"The claim form for doulas has no place for the address where you saw a client, so the rate doesn't depend on where the visit happens. The state's Medicaid maternal and child health policy team told me the ZIP code of the person on Medicaid decides the rate. So your client's ZIP code decides if you're paid the New York City rate or the rate for the rest of the state."
				]
			}
		]
	},
	{
		code: 'OH',
		intro: [
			'Ohio Medicaid has paid certified doulas since October 2024: 48 units of 15 minutes before and after the birth, and the birth, however long labor lasts.'
		],
		regions: ONE_REGION,
		services: {
			support: {
				label: 'Before and after the birth, per 15 minutes',
				detail: 'Up to 48 units, 12 hours. More need approval first.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			birth: {
				label: 'Birth',
				detail: 'However long labor lasts. Once in 10 months.',
				unit: 'birth',
				units: 'births'
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy (48 units and the birth)',
		caption: "Fee-for-service rates in Ohio Medicaid's January 2026 services overview"
	},
	{
		code: 'OK',
		intro: [
			'SoonerCare, Oklahoma Medicaid, has paid doulas since July 1, 2023: up to 8 visits before and after the birth, each at least 60 minutes, and the birth. It pays a share of what it pays a physician: 40% for a visit or a cesarean, and 65% for any other birth.',
			"These are the dollar amounts the Oklahoma Health Care Authority proposed when the benefit started in 2023. Its fee schedule doesn't list a doula rate, and physician rates have changed since, so ask the Authority before you count on them. The birth is priced by how the baby is born, so there's no calculator here."
		],
		regions: ONE_REGION,
		services: {
			visit: {
				label: 'Visit before or after the birth',
				detail: 'Up to 8, each at least 60 minutes.',
				unit: 'visit',
				units: 'visits'
			},
			vaginal: { label: 'Birth, vaginal delivery', unit: 'birth', units: 'births' },
			cesarean: { label: 'Birth, cesarean delivery', unit: 'birth', units: 'births' },
			vbac: { label: 'Birth, vaginal delivery after a previous cesarean', unit: 'birth', units: 'births' },
			'cesarean-after-trial': {
				label: 'Birth, cesarean after trying a vaginal delivery after a previous cesarean',
				unit: 'birth',
				units: 'births'
			}
		},
		hasCalculator: false,
		caption: 'Rates the Oklahoma Health Care Authority proposed for July 1, 2023'
	},
	{
		code: 'OR',
		intro: [
			'The Oregon Health Plan pays a package for each pregnancy: 2 visits before the birth, 2 after, and the birth. It pays for up to 4 more visits, any time up to 12 months after the pregnancy ends.',
			"If you can't do the whole package, you bill the birth and each visit separately. The table has those rates, and the calculator adds up the package."
		],
		regions: ONE_REGION,
		services: {
			package: {
				label: 'The package: 4 visits and the birth',
				detail: 'Billed once, after the birth.',
				unit: 'package',
				units: 'packages'
			},
			additional: {
				label: 'Additional visit',
				detail: 'Up to 4 more than the package, before or after the birth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits beyond the package'
			},
			'birth-only': {
				label: 'The day of the birth only, without the package',
				unit: 'birth',
				units: 'births',
				isCounted: false
			},
			'visit-only': {
				label: 'A visit, without the package',
				detail: 'Up to 2 before and 2 after the birth.',
				unit: 'visit',
				units: 'visits',
				isCounted: false
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy (the package and 4 more visits)',
		caption: 'Fee-for-service rates in the January 2025 billing guide'
	},
	{
		code: 'PA',
		intro: [
			'Pennsylvania Medical Assistance has paid certified perinatal doulas since January 1, 2025, in fee-for-service and managed care: up to 12 visits a calendar year before and after the birth, each at least 30 minutes, and the birth.',
			'A fee-for-service client needs a doula services recommendation form, signed by a physician or another licensed practitioner, before the first visit.'
		],
		notice: 'The managed care plans have to cover the same services, at a minimum. The rate a plan pays is in its contract with you.',
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Prenatal visit',
				detail: 'At least 30 minutes. The first one is in person. 12 visits a calendar year, before and after the birth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Prenatal visits'
			},
			postpartum: {
				label: 'Postpartum visit',
				detail: 'At least 30 minutes. The first one is in person. 12 visits a calendar year, before and after the birth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Postpartum visits'
			},
			birth: {
				label: 'Labor and delivery',
				detail: 'In person. 1 in a pregnancy.',
				unit: 'birth',
				units: 'births'
			},
			other: {
				label: 'Other doula services',
				detail: 'Fertility and pre-conception counseling, or support after a pregnancy loss, infant loss or abortion. 2 a calendar year.',
				unit: 'visit',
				units: 'visits',
				isCounted: false
			}
		},
		poolUnits: 'visits',
		caption: 'Fee-for-service rates in effect since January 1, 2025'
	},
	{
		code: 'RI',
		intro: [
			"Rhode Island Medicaid pays for 3 visits before the birth, the birth, and 3 visits after, each visit at least 60 minutes, and no more than $1,500 a pregnancy. A visit or birth you didn't bill can be billed as a visit after the birth instead."
		],
		regions: ONE_REGION,
		services: {
			prenatal: {
				label: 'Prenatal visit',
				detail: 'At least 60 minutes. Up to 3.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Prenatal visits'
			},
			birth: {
				label: 'Labor and delivery',
				detail: 'The code depends on how the baby is born. The rate is the same.',
				unit: 'birth',
				units: 'births'
			},
			postnatal: {
				label: 'Postnatal visit',
				detail: "At least 60 minutes. Up to 3, or up to 7 if you didn't bill the other visits or the birth.",
				unit: 'visit',
				units: 'visits',
				countLabel: 'Postnatal visits'
			}
		},
		poolUnits: 'payments',
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in the July 2023 Doula Services Manual'
	},
	{ code: 'SC', intro: [NOT_SETTLED], regions: ONE_REGION },
	{
		code: 'SD',
		intro: [
			'South Dakota Medicaid has paid doulas since January 1, 2025, with a referral from a physician, physician assistant, nurse practitioner or nurse midwife, up to $1,800 in a pregnancy, and more with approval first. Time before and after the birth is paid in 15-minute units, and the birth is a flat rate.',
			'The limit is in dollars, not visits, so this page has no calculator.'
		],
		regions: ONE_REGION,
		services: {
			support: {
				label: 'Doula support, per 15 minutes',
				detail: 'Before or after the birth, including care coordination.',
				unit: '15-minute unit',
				units: '15-minute units'
			},
			birth: { label: 'Labor and delivery, per day', detail: '1 in a pregnancy.', unit: 'birth', units: 'births' }
		},
		hasCalculator: false,
		caption: 'Rates in effect since July 1, 2026'
	},
	{
		code: 'TN',
		intro: [
			"TennCare doesn't pay doulas. A 2025 bill to add them, SB 44, passed the Senate only after the TennCare part was replaced with a doula certification process."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://wapp.capitol.tn.gov/apps/FindMyLegislator/', 'the Tennessee General Assembly')
	},
	{
		code: 'TX',
		intro: [
			"Texas Medicaid doesn't pay doulas. HB 1201, a 2025 pilot, passed the House and stopped in a Senate committee, and HB 538 was filed on November 9, 2026, for the 2027 session."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://wrm.capitol.texas.gov/', 'the Texas Legislature')
	},
	{
		code: 'UT',
		intro: [
			'Utah Medicaid has paid doulas since April 1, 2026, after SB 284 in 2025. Time during the pregnancy and after the birth is paid in 15-minute units, up to 32 units a year, and the birth is a flat rate, once a year.'
		],
		regions: ONE_REGION,
		services: {
			support: {
				label: 'Doula support, per 15 minutes',
				detail: 'During the pregnancy or after the birth. Up to 32 units a year, which is 8 hours.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			birth: { label: 'Labor support, per day', detail: '1 a year.', unit: 'birth', units: 'births' }
		},
		maximumLabel: 'Most you can bill in a year',
		caption: 'Rates in effect since April 1, 2026'
	},
	{
		code: 'VA',
		intro: [
			'Virginia Medicaid has paid community doulas since 2022. Since July 1, 2026, it pays for up to 4 visits before the birth, 6 in the 12 months after, and the birth. Visits are paid in 15-minute units: up to 6 units for the first visit before the birth, and up to 4 for every other visit.',
			'You bill each code with the HD modifier. There are 2 payments of $50 after the birth: one when the client sees an obstetric clinician, and one when the baby sees a pediatric clinician.'
		],
		regions: ONE_REGION,
		services: {
			initial: {
				label: 'First visit before the birth, per 15 minutes',
				detail: 'Up to 6 units.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'The first visit before the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			prenatal: {
				label: 'Other visits before the birth, per 15 minutes',
				detail: 'Up to 3 visits of 4 units each.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Other visits before the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			birth: {
				label: 'Labor and delivery',
				detail: 'The same rate for a vaginal or a cesarean birth.',
				unit: 'birth',
				units: 'births'
			},
			postpartum: {
				label: 'Visits after the birth, per 15 minutes',
				detail: 'Up to 6 visits of 4 units each.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Visits after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			},
			incentive: {
				label: 'Payment after the birth',
				detail: 'Up to 2: one for the client, one for the baby.',
				unit: 'payment',
				units: 'payments'
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Fee-for-service rates in effect since 2022'
	},
	{
		code: 'VT',
		intro: [
			'Act 50 of 2025 has Vermont Medicaid pay certified community-based perinatal doulas. Act 120 of 2026 moved the start to July 1, 2027, or whenever the federal government approves the change to the state plan, if that comes later.'
		],
		regions: ONE_REGION
	},
	{
		code: 'WA',
		intro: [
			'Apple Health, Washington Medicaid, pays for a prenatal intake visit, the birth, and up to 20 hours of visits before and after the birth, billed in 15-minute units.'
		],
		regions: ONE_REGION,
		services: {
			intake: {
				label: 'Prenatal intake visit',
				detail: '1 in a pregnancy.',
				unit: 'prenatal intake visit',
				units: 'prenatal intake visits'
			},
			birth: { label: 'Labor and delivery support', detail: '1 in a pregnancy.', unit: 'birth', units: 'births' },
			visits: {
				label: 'Prenatal and postpartum visits, per 15 minutes',
				detail: 'Up to 80 units, 20 hours, in a pregnancy. 6 of the 80 are kept for after the birth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour'
			}
		},
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in effect since January 1, 2025'
	},
	{
		code: 'WI',
		intro: [
			"Wisconsin Medicaid doesn't pay for doula care as a benefit of its own, the Department of Health Services told a news fact check in April 2026. The governor proposed it in the 2025-27 budget, and it didn't take effect."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://maps.legis.wisconsin.gov/', 'the Wisconsin State Legislature')
	},
	{
		code: 'WV',
		intro: [
			"West Virginia Medicaid doesn't pay doulas. Senate Bill 470, introduced in 2026, would have it cover doula care. It went to committee."
		],
		regions: ONE_REGION
	},
	{
		code: 'WY',
		intro: [
			"Wyoming Medicaid doesn't pay doulas, a 2025 report from the Legislative Service Office to an interim committee says."
		],
		regions: ONE_REGION,
		findLegislator: legislature('https://wyoleg.gov/Legislators/Find', 'the Wyoming Legislature')
	}
];
