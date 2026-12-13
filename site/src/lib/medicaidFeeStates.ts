import { CALCULATOR_STATE_SLUGS } from '#lib/medicaidCalculatorStates.js';
import { checkStates, ONE_REGION, type StateFees } from '#lib/medicaidFees.js';
import type { SearchPageSource } from '#lib/searchPage.js';

/**
 * Each state's figures (#3326). A rate is printed only where it was read on the state's own host
 * (or in an approved State Plan Amendment or the state's statute) on the check date; a state whose
 * rate is not published says so, and names where the state says it is. docs/research/medicaid-doula-fees.md
 * records the line each figure was read from. New York's are #3086's, unchanged.
 */

const CHECKED = '2026-12-12';
const REREAD = '2026-12-13';

function source(url: string, title: string, checked = CHECKED): SearchPageSource {
	const parsed = new URL(url);
	parsed.searchParams.set('utm_source', 'doula.cloud');
	parsed.searchParams.set('utm_medium', 'referral');
	return { url: parsed.href, title, checked };
}

function legislature(url: string, name: string): { url: string; name: string } {
	const parsed = new URL(url);
	parsed.searchParams.set('utm_source', 'doula.cloud');
	parsed.searchParams.set('utm_medium', 'referral');
	return { url: parsed.href, name };
}

const NOT_SETTLED =
	"I couldn't settle from the state's own documents whether Medicaid here pays doulas, so this page doesn't say yet.";

function unsettled(code: string, intro: string[] = [NOT_SETTLED], sources: SearchPageSource[] = []): StateFees {
	return { code, status: 'unconfirmed', intro, regions: ONE_REGION, services: [], sources, updated: CHECKED };
}

const STATES: StateFees[] = [
	{
		code: 'AL',
		status: 'no-benefit',
		intro: [
			"Alabama Medicaid doesn't pay doulas yet. The agency says its next step under the federal Transforming Maternal Health model is a State Plan Amendment to cover doula services."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://alaleg.gov/find-your-legislators', 'the Alabama Legislature'),
		sources: [
			source(
				'https://medicaid.alabama.gov/content/2.0_Newsroom/2.7_Special_Initiatives/2.7.7_Transforming_Maternal_Health_TMaH_Model.aspx',
				'Transforming Maternal Health (TMaH) Model'
			)
		],
		updated: CHECKED
	},
	unsettled('AK'),
	{
		code: 'AZ',
		status: 'fee-schedule',
		intro: [
			'AHCCCS, Arizona Medicaid, has paid certified doulas since October 1, 2024. Time before and after the birth is paid in 15-minute units, and the birth is a flat rate for the day.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'support',
				label: 'Doula support, per 15 minutes',
				code: 'T1032',
				detail: 'Before or after the birth, up to 2 hours at a time. More needs approval first.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				cents: { all: 1628 }
			},
			{
				id: 'birth',
				label: 'Birth, per day',
				code: 'T1033',
				detail: 'Once a day, and once every 9 months.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 78_132 }
			}
		],
		caption: 'Fee-for-service rates in effect since October 1, 2026',
		sources: [
			source('https://azahcccs.gov/PlansProviders/Downloads/FFSrates/Doula/FY27_FinalDoulaRates.xlsx', 'Final Doula Fee Schedule, effective 10/1/2026'),
			source('https://azahcccs.gov/PlansProviders/Downloads/OtherProviderProgramsAndInitiatives/DoulaFAQs.pdf', 'Doula FAQs')
		],
		updated: CHECKED
	},
	{
		code: 'AR',
		status: 'fee-schedule',
		intro: [
			'Arkansas Medicaid pays certified community-based doulas for services on or after March 1, 2026. Its fee schedule prices the birth by how the baby is born.',
			"The schedule doesn't list a visit rate or visit limits, so this page has no visits and no calculator. Ask Arkansas Medicaid before you count on a visit rate."
		],
		regions: ONE_REGION,
		services: [
			{ id: 'vaginal', label: 'Birth, vaginal delivery', code: '59409 HD', unit: 'birth', units: 'births', max: 1, cents: { all: 46_855 } },
			{ id: 'cesarean', label: 'Birth, cesarean delivery', code: '59514 HD', unit: 'birth', units: 'births', max: 1, cents: { all: 32_545 } },
			{ id: 'vbac', label: 'Birth, vaginal delivery after a previous cesarean', code: '59612 HD', unit: 'birth', units: 'births', max: 1, cents: { all: 52_778 } },
			{
				id: 'cesarean-after-trial',
				label: 'Birth, cesarean after trying a vaginal delivery after a previous cesarean',
				code: '59620 HD',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 54_650 }
			}
		],
		hasCalculator: false,
		caption: 'Supportive Maternal Care fee schedule, as run on August 27, 2026',
		sources: [
			source('https://humanservices.arkansas.gov/wp-content/uploads/SMC-fees.pdf', 'Arkansas Medicaid Supportive Maternal Care Fee Schedule'),
			source('https://www.medicaid.gov/medicaid/spa/downloads/AR-26-0004.pdf', 'Arkansas State Plan Amendment 26-0004')
		],
		updated: CHECKED
	},
	{
		code: 'CA',
		status: 'fee-schedule',
		intro: [
			"Medi-Cal, California's Medicaid program, pays doulas in fee-for-service and in its managed care plans, for visits before and after the birth, labor and delivery, and support after a miscarriage or abortion. You bill each code with the XP modifier.",
			"A recommendation from a licensed provider covers the first visit, 8 more visits, the birth and 2 long visits after it. A second recommendation covers up to 9 more visits after the birth. You bill only one of the birth, miscarriage or abortion codes, so there's no calculator here."
		],
		regions: ONE_REGION,
		services: [
			{ id: 'initial', label: 'First visit, 90 minutes', code: 'Z1032', unit: 'visit', units: 'visits', max: 1, cents: { all: 19_798 } },
			{
				id: 'visit',
				label: 'Visit before or after the birth',
				code: 'Z1034',
				detail: 'Up to 8.',
				unit: 'visit',
				units: 'visits',
				max: 8,
				cents: { all: 16_211 }
			},
			{ id: 'vaginal', label: 'Birth, vaginal delivery', code: '59409', unit: 'birth', units: 'births', max: 1, cents: { all: 68_507 } },
			{
				id: 'vbac',
				label: 'Birth, vaginal delivery after a previous cesarean',
				code: '59612',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 76_869 }
			},
			{ id: 'cesarean', label: 'Birth, cesarean delivery', code: '59620', unit: 'birth', units: 'births', max: 1, cents: { all: 79_573 } },
			{
				id: 'miscarriage',
				label: 'Support during or after a miscarriage',
				code: 'T1033',
				unit: 'payment',
				units: 'payments',
				max: 1,
				cents: { all: 25_085 }
			},
			{
				id: 'abortion',
				label: 'Support during or after an abortion',
				code: '59840',
				unit: 'payment',
				units: 'payments',
				max: 1,
				cents: { all: 25_085 }
			},
			{
				id: 'extended',
				label: 'Long visit after the birth',
				code: 'T1032',
				detail: 'Up to 2.',
				unit: 'visit',
				units: 'visits',
				max: 2,
				cents: { all: 48_636 }
			},
			{
				id: 'additional',
				label: 'More visits after the birth',
				code: 'Z1038',
				detail: 'Up to 9, with a second recommendation.',
				unit: 'visit',
				units: 'visits',
				max: 9,
				cents: { all: 16_211 }
			}
		],
		hasCalculator: false,
		caption: 'Fee-for-service rates for services on or after January 1, 2024',
		sources: [
			source('https://www.dhcs.ca.gov/providers-partners/medi-cal-ffs-doula-billing-codes-chart/', 'Medi-Cal FFS Doula Billing Codes Chart', REREAD),
			source(
				'https://www.dhcs.ca.gov/providers-partners/doula-services-frequently-asked-questions-doula-providers-reimbursement-faq/',
				'Doula Services Frequently Asked Questions, Doula Providers: Reimbursement'
			)
		],
		updated: REREAD
	},
	{
		code: 'CO',
		status: 'fee-schedule',
		intro: [
			'Health First Colorado, the state Medicaid program, pays for up to 3 hours of doula time before the birth, 3 hours after it, and the birth. Time is billed in 15-minute units.'
		],
		notice:
			"Colorado's Medicaid health plans don't include doula care, so the state pays these rates for every member, in any plan.",
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Before the birth, per 15 minutes',
				code: 'T1032',
				detail: 'Up to 12 units, 3 hours, in a pregnancy. In person or by telehealth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before the birth, in 15-minute units',
				max: 12,
				cents: { all: 2450 }
			},
			{
				id: 'postpartum',
				label: 'After the birth, per 15 minutes',
				code: 'T1032',
				detail: 'Up to 12 units, 3 hours, in a pregnancy. In person or by telehealth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time after the birth, in 15-minute units',
				max: 12,
				cents: { all: 2450 }
			},
			{
				id: 'birth',
				label: 'Birth',
				code: 'T1033',
				detail: "In person, however long labor lasts. 1 in a pregnancy.",
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 88_200 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy (24 units and the birth)',
		caption: 'Fee-for-service rates in effect since July 1, 2026',
		sources: [
			source(
				'https://hcpf.colorado.gov/sites/g/files/lrnvjt4251/files/01_CO_Fee%20Schedule_Health%20First%20Colorado_07012026%20v1.7.xlsx',
				'Health First Colorado Fee Schedule, July 1, 2026'
			),
			source('https://hcpf.colorado.gov/doula-manual', 'Doula Services Billing Manual')
		],
		updated: CHECKED
	},
	{
		code: 'CT',
		status: 'fee-schedule',
		intro: [
			"HUSKY Health, Connecticut's Medicaid program, has paid certified doulas since January 1, 2025, for up to 4 visits before or after the birth, and the birth."
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'visit',
				label: 'Perinatal visit',
				code: 'T1033',
				detail: 'Up to 4 before or after the birth. More visits need a medical reason.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Perinatal visits',
				countHint: 'Before or after the birth',
				max: 4,
				cents: { all: 10_000 }
			},
			{
				id: 'birth',
				label: 'Birth',
				code: 'T1033 HD',
				detail: 'A flat fee. 1 in a pregnancy.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 80_000 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy (4 visits and the birth)',
		caption: 'Rates in effect since January 1, 2025',
		sources: [
			source(
				'https://www.ctdssmap.com/CTPortal/Information/Get-Download-File?Filename=pb2025_14.pdf&URI=Bulletins/pb2025_14.pdf',
				'Provider Bulletin 2025-14, New Coverage of Certified Doulas'
			)
		],
		updated: CHECKED
	},
	{
		code: 'DE',
		status: 'fee-schedule',
		intro: [
			'Delaware Medicaid has paid for doula care since January 1, 2024: up to 3 visits before the birth, the birth, and up to 3 visits after, with more after the birth when a clinician recommends them. Visits are paid in 15-minute units, up to 6 units a visit, and the birth is a flat rate. You get an extra payment for doing all 3 visits before, the birth, and all 3 after for the same client.',
			"None of the fee schedules Delaware posts lists a doula rate. These are the rates two of the state's Medicaid plans, AmeriHealth Caritas Delaware and Delaware First Health, say they pay. Both print the same amounts. Ask the client's plan before you count on them."
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Visits before the birth, per 15 minutes',
				code: 'T1032',
				detail: 'Up to 3 visits of 6 units each.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Visits before the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 18,
				cents: { all: 1583 }
			},
			{ id: 'birth', label: 'Labor and delivery', code: 'T1033', detail: '1 in a pregnancy.', unit: 'birth', units: 'births', max: 1, cents: { all: 47_700 } },
			{
				id: 'postpartum',
				label: 'Visits after the birth, per 15 minutes',
				code: 'T1032 HD',
				detail: 'Up to 3 visits of 6 units each.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Visits after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 18,
				cents: { all: 1583 }
			},
			{
				id: 'incentive',
				label: 'Payment for the full set',
				code: 'T5999 HD',
				detail: 'When you do all 3 visits before, the birth, and all 3 after.',
				unit: 'payment',
				units: 'payments',
				max: 1,
				cents: { all: 10_000 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: "Rates two of Delaware's Medicaid plans publish",
		sources: [
			source('https://www.delawarefirsthealth.com/providers/resources/doula-services.html', 'Delaware First Health, Doula Services', REREAD),
			source(
				'https://www.amerihealthcaritasde.com/content/dam/amerihealth-caritas/acde/pdf/provider/updates/2024/connections-newsletter-summer-2024.pdf.coredownload.inline.pdf',
				'AmeriHealth Caritas Delaware, Connections provider newsletter, Summer 2024',
				REREAD
			),
			source(
				'https://archive.regulations.delaware.gov/register/december2023/final/27%20DE%20Reg%20428%2012-01-23.htm',
				'27 DE Reg. 428, State Plan Amendment adding doula services'
			),
			source('https://www.medicaid.gov/medicaid/spa/downloads/DE-25-0002.pdf', 'Delaware State Plan Amendment 25-0002, Doula Services'),
			source('https://medicaidpublications.dhss.delaware.gov/docs/search/EntryId/17', 'DMAP Fee Schedules')
		],
		updated: CHECKED
	},
	{
		code: 'DC',
		status: 'fee-schedule',
		intro: [
			'DC Medicaid pays for up to 12 doula visits across pregnancy, the birth and after it. Time after the birth is paid in 15-minute units. The rates are set for each calendar year.'
		],
		notice: "These are the 2026 rates. The 2027 rates weren't posted when this page was checked.",
		regions: ONE_REGION,
		services: [
			{
				id: 'visit',
				label: 'Perinatal visit',
				code: '99600 HD',
				detail: 'Paid as one visit however long it lasts. Up to 12 visits in all.',
				unit: 'visit',
				units: 'visits',
				cents: { all: 10_789 }
			},
			{
				id: 'birth',
				label: 'Birth',
				code: '59400, 59514 or 59612 with HD',
				detail: 'The code depends on how the baby is born. The rate is the same.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 76_298 }
			},
			{
				id: 'postpartum',
				label: 'After the birth, per 15 minutes',
				code: '99199 HD',
				detail: 'Up to 24 units, 6 hours, in one visit.',
				unit: 'unit',
				units: 'units',
				cents: { all: 1348 }
			},
			{
				id: 'incentive',
				label: 'Incentive payment',
				code: '99199 HD U8',
				detail: 'When your client also sees an obstetric doctor 7 to 84 days after the birth.',
				unit: 'payment',
				units: 'payments',
				max: 1,
				cents: { all: 10_000 }
			}
		],
		hasCalculator: false,
		caption: 'Rates for January 1 through December 31, 2026',
		sources: [
			source(
				'https://dhcf.dc.gov/sites/default/files/dc/sites/dhcf/publication/attachments/Transmittal%2025-36%20-%20Medicaid%20Doula%20Services%20Rate%20Change%20CY2026.pdf',
				'Transmittal 25-36, CY 2026 Medicaid Doula Service Rates'
			),
			source(
				'https://dhcf.dc.gov/sites/default/files/dc/sites/dhcf/Medicaid%20Doula%20Provider%20Manual%20%5BPDF%20RESOURCE%5D.pdf',
				'Medicaid Doula Provider Manual'
			)
		],
		updated: CHECKED
	},
	{
		code: 'FL',
		status: 'no-benefit',
		intro: [
			"Florida Medicaid doesn't pay doulas itself. Its contract with the Medicaid managed care plans lets a plan offer doula care as an extra benefit, at a rate the plan sets, so ask the client's plan."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://www.flsenate.gov/Senators/Find', 'the Florida Senate'),
		sources: [
			source(
				'https://ahca.myflorida.com/file/medicaid/Health_Attachment%20I%20-%20Scope%20of%20Services_July%202026.pdf',
				'Statewide Medicaid Managed Care contract, Attachment I, Scope of Services, July 2026'
			)
		],
		updated: CHECKED
	},
	{
		code: 'GA',
		status: 'no-benefit',
		intro: [
			"Georgia Medicaid doesn't pay doulas. A State Auditor's fiscal note from January 2026 says Georgia doesn't license doulas, which Medicaid payment needs, and that the state plan would have to change."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://www.legis.ga.gov/members/find-my-legislator', 'the Georgia General Assembly'),
		sources: [
			source('https://opb.georgia.gov/document/fiscal-notes-2026/lc-46-1042/download', 'Fiscal Note for House Bill LC 46 1042, January 2026')
		],
		updated: CHECKED
	},
	unsettled('HI'),
	unsettled('ID'),
	{
		code: 'IL',
		status: 'fee-schedule',
		intro: [
			'Illinois Medicaid pays doulas the same rates statewide. Time before and after the birth is paid in 15-minute units, with a daily limit and no limit for the pregnancy. The birth, going with your client to a postpartum visit and the first newborn visit are flat rates.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Prenatal education, per 15 minutes',
				code: 'S9445',
				detail: 'Up to 8 units, 2 hours, a day. Telehealth allowed.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before the birth, in 15-minute units',
				cents: { all: 1500 }
			},
			{
				id: 'prenatal-group',
				label: 'Prenatal education in a group, per 15 minutes, for each client',
				code: 'S9445 HQ',
				detail: 'Up to 8 units, 2 hours, a day.',
				unit: 'unit',
				units: 'units',
				isCounted: false,
				cents: { all: 500 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery support',
				code: '59409, 59514, 59612 or 59620',
				detail: 'The code depends on how the baby is born. The rate is the same.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 72_000 }
			},
			{
				id: 'postpartum',
				label: 'Postpartum education, advocacy and connection to resources, per 15 minutes',
				code: 'S9444',
				detail: 'Up to 16 units, 4 hours, a day. Telehealth allowed.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time after the birth, in 15-minute units',
				cents: { all: 1500 }
			},
			{
				id: 'postpartum-group',
				label: 'Postpartum education in a group, per 15 minutes, for each client',
				code: 'S9444 HQ',
				detail: 'Up to 8 units, 2 hours, a day.',
				unit: 'unit',
				units: 'units',
				isCounted: false,
				cents: { all: 500 }
			},
			{
				id: 'postpartum-visit',
				label: "Going with your client to a postpartum visit",
				code: '59430',
				detail: 'Up to 2 in a pregnancy, one within 26 days of the birth and one 27 to 89 days after.',
				unit: 'postpartum visit',
				units: 'postpartum visits',
				countLabel: 'Postpartum visits you went to',
				max: 2,
				cents: { all: 5000 }
			},
			{
				id: 'newborn-visit',
				label: 'Going with your client to the first newborn visit',
				code: '99381',
				detail: 'Within 2 weeks of the birth. 1 in a pregnancy.',
				unit: 'newborn visit',
				units: 'newborn visits',
				max: 1,
				cents: { all: 5000 }
			},
			{
				id: 'loss',
				label: 'Support during or after a miscarriage or abortion, per 15 minutes',
				code: 'T1032',
				detail: 'Up to 8 units, 2 hours, a day.',
				unit: 'unit',
				units: 'units',
				isCounted: false,
				cents: { all: 1500 }
			}
		],
		caption: 'Statewide rates on the fee schedule effective May 1, 2026',
		sources: [
			source(
				'https://hfs.illinois.gov/content/dam/soi/en/web/hfs/medicalproviders/medicaidreimbursement/doula/doulafsupdated10152026.pdf',
				'Fee Schedule For Doulas, effective 05/01/2026, updated 10/15/2026'
			),
			source('https://hfs.illinois.gov/medicalproviders/notices/notice.prn260505a.html', 'Provider notice of May 5, 2026, maximum daily quantity limits')
		],
		updated: CHECKED
	},
	{
		code: 'IN',
		status: 'no-benefit',
		intro: [
			"Indiana Medicaid doesn't pay doulas. Its professional fee schedule lists both doula codes, T1032 and T1033, as not covered, at $0."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://iga.in.gov/legislative/find-legislators', 'the Indiana General Assembly'),
		sources: [
			source(
				'https://www.in.gov/medicaid/providers/files/IHCP-Professional-Fee-Schedule-With-Cutbacks.xlsx',
				'IHCP Professional Fee Schedule, last updated June 9, 2026'
			)
		],
		updated: CHECKED
	},
	{
		code: 'IA',
		status: 'no-benefit',
		intro: [
			"Iowa Medicaid doesn't pay doulas. Senate File 132, introduced in 2025, would have the state's health department cover doula care and set a rate."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://www.legis.iowa.gov/legislators/find', 'the Iowa Legislature'),
		sources: [source('https://www.legis.iowa.gov/docs/publications/LGI/91/attachments/SF132.html', 'Senate File 132, 91st General Assembly')],
		updated: CHECKED
	},
	{
		code: 'KS',
		status: 'fee-schedule',
		intro: [
			'KanCare, Kansas Medicaid, has paid doulas since July 1, 2024, from conception through a year after the birth. Visits are paid in 15-minute units, and the birth is a flat rate.',
			'These are the rates in the bulletin that started the benefit, from May 2024. The bulletin says rates can change, so check with the Kansas Medical Assistance Program before you count on them.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Before the birth, per 15 minutes',
				code: 'T1032',
				detail: 'Up to 28 units, which is 7 hours.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 28,
				cents: { all: 1500 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery',
				code: 'T1033',
				detail: 'Once in 280 days.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 50_000 }
			},
			{
				id: 'postpartum',
				label: 'After the birth, per 15 minutes',
				code: 'T1032 TS',
				detail: 'Up to 25 units, which is 6 hours and 15 minutes.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 25,
				cents: { all: 1500 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in KMAP General Bulletin 24099, May 2024',
		sources: [
			source(
				'https://portal.kmap-state-ks.us/Documents/Provider/Bulletins/24099%20%20-%20General%20-%20Doulas_Enrollment_and_Coverage.pdf',
				'KMAP General Bulletin 24099, Doulas Enrollment and Coverage', REREAD
			)
		],
		updated: REREAD
	},
	{
		code: 'KY',
		status: 'no-benefit',
		intro: [
			"Kentucky Medicaid doesn't pay doulas. Some of its managed care plans offer doula care as an extra, so ask the client's plan."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://apps.legislature.ky.gov/findyourlegislator/findyourlegislator.html', 'the Kentucky General Assembly'),
		sources: [
			source('https://apps.legislature.ky.gov/record/26rs/HB471.html', 'House Bill 471, 2026 Regular Session'),
			source('https://www.humana.com/medicaid/kentucky-medicaid/benefits/vab?p=1', 'Humana Healthy Horizons in Kentucky, 2026 extras')
		],
		updated: CHECKED
	},
	{
		code: 'LA',
		status: 'fee-schedule',
		intro: [
			'Louisiana Medicaid pays doulas for services on or after January 20, 2026, and its managed care plans since January 1, 2026: up to 5 visits before the birth and 3 after, each up to 90 minutes, and the birth.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'visit',
				label: 'Visit before or after the birth',
				code: 'S9445',
				detail: 'Up to 8, each up to 90 minutes.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits',
				countHint: 'Up to 5 before the birth and 3 after',
				max: 8,
				cents: { all: 6969 }
			},
			{ id: 'birth', label: 'Labor and delivery', code: '99199', detail: '1 in a pregnancy.', unit: 'birth', units: 'births', max: 1, cents: { all: 45_900 } }
		],
		maximumLabel: 'Most you can bill for one pregnancy (8 visits and the birth)',
		caption: 'Fee-for-service rates on the Professional Services fee schedule for July 1, 2026',
		sources: [
			source(
				'https://www.lamedicaid.com/provweb1/fee_schedules/ProServLabXRayRadASC_Fee.htm',
				'Louisiana Medicaid Professional Services Fee Schedule, for dates of service on and after July 1, 2026', REREAD
			),
			source('https://ldh.la.gov/assets/medicaid/StatePlan/Amend2025/25-0024/25-0024-CMS-Approval.pdf', 'Louisiana State Plan Amendment 25-0024'),
			source(
				'https://ldh.la.gov/assets/medicaid/PC-PM/11_13_25/Professional-Services---5.1---Obstetrics---11.13.25---PC.pdf',
				'Professional Services Provider Manual, section 5.1, Obstetrics'
			)
		],
		updated: REREAD
	},
	{
		code: 'ME',
		status: 'not-yet-live',
		intro: [
			'A 2025 Maine law (LD 1523) tells MaineCare to develop doula coverage, with payment planned to start January 1, 2028, if the money is there. MaineCare began setting the rate in December 2025.'
		],
		regions: ONE_REGION,
		services: [],
		sources: [
			source(
				'https://legislature.maine.gov/legis/bills/getPDF.asp?paper=HP1008&item=3&snum=132',
				'Resolve, to Develop MaineCare Coverage for Doula Services'
			),
			source(
				'https://www.maine.gov/dhhs/oms/providers/provider-bulletins/rate-determination-initiation-notice-doula-service',
				'Rate Determination Initiation Notice for Doula Services, December 23, 2025'
			)
		],
		updated: CHECKED
	},
	{
		code: 'MD',
		status: 'fee-schedule',
		intro: [
			'Maryland Medicaid pays for up to 8 doula visits before and after the birth, and the birth. Each visit is 60 minutes, billed as four 15-minute units, and a visit after the birth pays more.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Before the birth, per 15 minutes',
				code: 'T1032',
				detail: '4 units in a visit. In person or by telehealth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before the birth, in 15-minute units',
				countHint: '4 units is a visit',
				max: 32,
				cents: { all: 1662 }
			},
			{
				id: 'postpartum',
				label: 'After the birth, per 15 minutes',
				code: 'T1032 U9',
				detail: '4 units in a visit. In person or by telehealth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time after the birth, in 15-minute units',
				countHint: '4 units is a visit',
				max: 32,
				cents: { all: 1962 }
			},
			{
				id: 'birth',
				label: 'Birth',
				code: 'T1033',
				detail: 'A flat rate, in person. 1 in a pregnancy.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 80_000 }
			}
		],
		pools: [{ ids: ['prenatal', 'postpartum'], max: 32, units: 'units (8 visits)' }],
		maximumLabel: 'Most you can bill for one pregnancy (8 visits and the birth)',
		caption: 'Rates in effect since July 1, 2023',
		sources: [
			source(
				'https://health.maryland.gov/mmcp/provider/Documents/transmittals/PT84-26_Claim_Resubmission_and_Billing_Clarification_for_Doula_Services.pdf',
				'PT 84-26, Claim Resubmission and Billing Clarification for Doula Services'
			)
		],
		updated: CHECKED
	},
	{
		code: 'MA',
		status: 'fee-schedule',
		intro: [
			'MassHealth has paid doulas since December 8, 2023. A visit pays by its length, and the birth is a flat rate. Visits pay no more than $800 in all for a pregnancy and the year after, unless MassHealth approves more first.',
			"Because the limit is in dollars, not visits, this page has no calculator."
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'visit',
				label: 'Perinatal visit, up to 60 minutes',
				code: '99600',
				unit: 'visit',
				units: 'visits',
				cents: { all: 10_000 }
			},
			{
				id: 'long-visit',
				label: 'Perinatal visit, 61 to 90 minutes',
				code: '99600 TF',
				unit: 'visit',
				units: 'visits',
				cents: { all: 15_000 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery support',
				code: '99199',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 90_000 }
			}
		],
		hasCalculator: false,
		caption: 'Rates in effect since December 8, 2023',
		sources: [
			source(
				'https://www.mass.gov/doc/rates-for-doula-services-effective-december-8-2023-0/download',
				'101 CMR 319.00, Rates for Doula Services, effective December 8, 2023'
			)
		],
		updated: CHECKED
	},
	{
		code: 'MI',
		status: 'fee-schedule',
		intro: [
			'Michigan Medicaid pays for up to 12 doula visits before and after the birth, and the birth. From January 1, 2027, it also pays for labor and delivery support at a home birth.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'visit',
				label: 'Prenatal or postpartum visit',
				code: 'S9445 HD',
				detail: 'Up to 12 in a pregnancy. Up to 6 more with approval.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits',
				countHint: 'Before or after the birth',
				max: 12,
				cents: { all: 10_000 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery support',
				code: 'T1033 HD',
				detail: '1 in a pregnancy.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 150_000 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy (12 visits and the birth)',
		caption: 'Rates in effect since October 1, 2024',
		sources: [
			source(
				'https://content.govdelivery.com/attachments/MIDHHS/2024/09/26/file_attachments/3011696/Final%20Bulletin%20MMP%2024-40-Doula.pdf',
				'Medical Services Administration Bulletin MMP 24-40, Doula Services'
			),
			source(
				'https://content.govdelivery.com/attachments/MIDHHS/2026/11/02/file_attachments/3842668/Final%20Bulletin%20MMP%2026-43-Homebirth-Final.pdf',
				'Medical Services Administration Bulletin MMP 26-43'
			)
		],
		updated: CHECKED
	},
	{
		code: 'MN',
		status: 'fee-schedule',
		intro: [
			'Minnesota law sets what Medicaid pays a certified doula: a rate for each visit before or after the birth, and a rate for the birth. Medicaid pays for up to 18 sessions in a pregnancy, the birth included, without approval first. More needs approval first.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'visit',
				label: 'Prenatal or postpartum visit',
				code: 'T1033',
				detail: 'Before or after the birth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits',
				countHint: 'Before or after the birth',
				max: 17,
				cents: { all: 10_000 }
			},
			{
				id: 'birth',
				label: 'Birth',
				code: 'T1033 U4',
				detail: 'Attending and supporting the birth.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 140_000 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy without approval first (17 visits and the birth)',
		caption: 'Rates set by Minnesota Statutes, section 256B.758, since January 1, 2024',
		sources: [
			source('https://www.revisor.mn.gov/statutes/cite/256B.758', 'Minnesota Statutes 2026, section 256B.758, Reimbursement for Doula Services'),
			source('https://www.dhs.state.mn.us/dhs16_190890', 'MHCP Provider Manual, Doula Services, revised August 11, 2026')
		],
		updated: CHECKED
	},
	{
		code: 'MS',
		status: 'no-benefit',
		intro: [
			"Mississippi Medicaid doesn't pay doulas. A November 2026 news report says the Division of Medicaid wouldn't say whether it will use a federal grant that requires paying doulas by the end of 2027."
		],
		regions: ONE_REGION,
		services: [],
		sources: [
		source(
			'https://mississippitoday.org/2026/11/04/mississippi-medicaid-wont-confirm-if-it-will-use-federal-grant-to-pay-for-doulas-next-year/',
			"Mississippi Medicaid won't confirm if it will use federal grant to pay for doulas next year"
		)
		],
		updated: CHECKED
	},
	{
		code: 'MO',
		status: 'fee-schedule',
		intro: [
			'MO HealthNet, Missouri Medicaid, has paid doulas since October 1, 2024: 6 sessions before and after the birth, 2 lactation sessions, up to 10 contacts helping your client find services, and the birth. Since December 15, 2025, a cesarean birth pays the same as a vaginal one.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Prenatal session',
				code: 'S9445 TH',
				detail: '60 minutes or more. 6 sessions in all, before and after the birth.',
				unit: 'session',
				units: 'sessions',
				countLabel: 'Prenatal sessions',
				max: 6,
				cents: { all: 7500 }
			},
			{
				id: 'postpartum',
				label: 'Postpartum session',
				code: 'S9445 TS',
				detail: '60 minutes or more. 6 sessions in all, before and after the birth.',
				unit: 'session',
				units: 'sessions',
				countLabel: 'Postpartum sessions',
				max: 6,
				cents: { all: 7500 }
			},
			{
				id: 'lactation',
				label: 'Lactation education and support session',
				code: 'S9443',
				detail: '30 minutes or more. Up to 2.',
				unit: 'session',
				units: 'sessions',
				countLabel: 'Lactation sessions',
				max: 2,
				cents: { all: 5000 }
			},
			{
				id: 'navigation',
				label: 'Community navigation',
				code: 'S9482',
				detail: '15 minutes or more, in person or by phone. Up to 10.',
				unit: 'contact',
				units: 'contacts',
				countLabel: 'Community navigation contacts',
				max: 10,
				cents: { all: 2500 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery, the first 24 hours',
				code: 'T1033',
				detail: '1 in a pregnancy.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 80_000 }
			},
			{
				id: 'long-labor',
				label: 'Labor and delivery past 24 hours, per 15 minutes',
				code: 'T1032',
				detail: 'Up to 95 units, 23 hours 45 minutes.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Labor past 24 hours, in 15-minute units',
				max: 95,
				cents: { all: 500 }
			}
		],
		pools: [{ ids: ['prenatal', 'postpartum'], max: 6, units: 'sessions' }],
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in effect since October 1, 2024',
		sources: [
			source('https://mydss.mo.gov/sites/mydss/files/media/pdf/2025/01/Revised%20Doula%20Bulletin_0.pdf', 'MO HealthNet Doula Services bulletin, effective October 1, 2024'),
			source('https://mydss.mo.gov/sites/mydss/files/media/file/2026/03/Doula%20Bulletin.docx', 'MO HealthNet Doula bulletin, effective December 15, 2025')
		],
		updated: CHECKED
	},
	{
		code: 'MT',
		status: 'fee-schedule',
		intro: [
			'Montana Medicaid has paid licensed doulas since July 1, 2026: 6 visits before the birth and 2 after, each up to 90 minutes, billed in 15-minute units, and the birth.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Before the birth, per 15 minutes',
				code: 'T1032',
				detail: '6 visits in 12 months, each up to 90 minutes, 6 units.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before the birth, in 15-minute units',
				max: 36,
				cents: { all: 1701 }
			},
			{
				id: 'postpartum',
				label: 'After the birth, per 15 minutes',
				code: 'T1032',
				detail: '2 visits in 12 months, each up to 90 minutes, 6 units.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time after the birth, in 15-minute units',
				max: 12,
				cents: { all: 1701 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery, per day',
				code: 'T1033',
				detail: '1 in 12 months.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 74_525 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy (48 units and the birth)',
		caption: 'Rates in effect since July 1, 2026',
		sources: [
			source('https://medicaidprovider.mt.gov/docs/feeschedules/2026/July2026DoulaServicesFeeSchedule.pdf', 'Montana Healthcare Programs Fee Schedule, Doula Services, July 1, 2026'),
			source('https://medicaidprovider.mt.gov/docs/providernotices/2026/DoulaProviderNoticeFinal.pdf', 'Doula provider notice')
		],
		updated: CHECKED
	},
	{
		code: 'NE',
		status: 'not-yet-live',
		intro: [
			'A 2026 Nebraska law (LB 958) has the Department of Health and Human Services pay for doula care no later than January 1, 2029, at rates the department sets. A work group plans how, with its plan due January 1, 2027.'
		],
		regions: ONE_REGION,
		services: [],
		sources: [source('https://nebraskalegislature.gov/laws/statutes.php?statute=68-9%2C113', 'Nebraska Revised Statutes 68-9,113')],
		updated: CHECKED
	},
	{
		code: 'NV',
		status: 'fee-schedule',
		intro: [
			"Nevada Medicaid has paid doulas since April 1, 2022: 4 visits before or up to 90 days after the birth, up to 2 more after certain care, and the birth. Rates are 10% higher for a client who lives outside urban Clark and Washoe counties."
		],
		regions: [
			{ id: 'urban', label: 'Urban Clark and Washoe counties' },
			{ id: 'rest-of-state', label: 'Rest of Nevada' }
		],
		services: [
			{
				id: 'visit',
				label: 'Visit',
				code: 'S9445',
				detail: 'Before the birth or up to 90 days after it. Up to 4, and up to 2 more after certain care.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits',
				countHint: 'Before or after the birth',
				max: 6,
				cents: { urban: 10_000, 'rest-of-state': 11_000 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery',
				code: '59409, 59514, 59612 or 59620',
				detail: 'Billed with the code for how the baby is born.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { urban: 90_000, 'rest-of-state': 99_000 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy (6 visits and the birth)',
		caption: 'Rates in effect since October 1, 2023, 10% higher for a client living outside urban Clark and Washoe counties',
		sources: [
			source('https://www.medicaid.gov/medicaid/spa/downloads/NV-23-0016.pdf', 'Nevada State Plan Amendment 23-0016, Doula Rates'),
			source('https://www.medicaid.gov/medicaid/spa/downloads/NV-25-0013.pdf', 'Nevada State Plan Amendment 25-0013'),
			source('https://www.medicaid.nv.gov/Downloads/provider/NV_BillingGuidelines_PT90.pdf', 'Provider Type 90 Billing Guide, Doula Services'),
			source('https://www.medicaid.nv.gov/Downloads/provider/web_announcement_3007_20230213.pdf', 'Web Announcement 3007, Additional Doula Visits Allowed')
		],
		updated: CHECKED
	},
	{
		code: 'NH',
		status: 'fee-schedule',
		intro: [
			'New Hampshire Medicaid pays certified doulas for services from October 1, 2025: up to 8 visits in a pregnancy, before or after the birth, paid in 15-minute units, and a flat rate for the birth. Both need approval first.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'support',
				label: 'Doula support, per 15 minutes',
				code: 'T1032',
				detail: 'Before or after the birth. Up to 32 units, which is 8 hours.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 32,
				cents: { all: 1250 }
			},
			{ id: 'birth', label: 'Birth, per day', code: 'T1033', detail: '1 in a pregnancy.', unit: 'birth', units: 'births', max: 1, cents: { all: 50_000 } }
		],
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in effect since October 1, 2025',
		sources: [
			source(
				'https://nhmmis.nh.gov/portals/wps/portal/DocumentsandForms',
				'2026 Fee Schedule, Covered Procedures Report with SA Requirements, as of 10-01-2026 (under Fee Schedules)'
			),
			source('https://www.medicaid.gov/medicaid/spa/downloads/NH-25-0015.pdf', 'New Hampshire State Plan Amendment 25-0015, Doula Service Coverage')
		],
		updated: CHECKED
	},
	{
		code: 'NJ',
		status: 'fee-schedule',
		intro: [
			'NJ FamilyCare has paid community doulas since 2021: up to 8 visits before or after the birth and the birth, or 12 visits for a client 19 or younger, through 180 days after the birth. Visits are paid in 15-minute units: up to 6 units for the first visit before the birth, and up to 4 for every other visit.',
			"That comes to at most $1,065 for 8 visits and the birth, or $1,331 for 12 visits and the birth, plus the $100 payment after the birth in the table."
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'support',
				label: 'Doula visit, per 15 minutes',
				detail: 'Before or after the birth. Up to 6 units for the first visit before the birth, 4 for any other.',
				unit: '15-minute unit',
				units: '15-minute units',
				cents: { all: 1662 }
			},
			{ id: 'birth', label: 'Birth', unit: 'birth', units: 'births', max: 1, cents: { all: 50_000 } },
			{
				id: 'incentive',
				label: 'Payment after the birth',
				detail: 'When you do a visit after the birth and the client sees an obstetric clinician after it.',
				unit: 'payment',
				units: 'payments',
				max: 1,
				cents: { all: 10_000 }
			}
		],
		hasCalculator: false,
		caption: 'Fee-for-service rates in effect since July 1, 2022',
		sources: [
			source('https://www.medicaid.gov/medicaid/spa/downloads/NJ-22-0020.pdf', 'New Jersey State Plan Amendment 22-0020, Doula Services'),
			source(
				'https://www.nj.gov/humanservices/dmahs/documents/providers-stakeholders/Newsletter_31-04_Doula.pdf',
				'Newsletter Volume 31 No. 04, Coverage of Doula Services'
			)
		],
		updated: CHECKED
	},
	{
		code: 'NM',
		status: 'fee-schedule',
		intro: [
			"New Mexico Medicaid has paid doulas since October 1, 2024. It pays for time before and after the birth in 15-minute units, up to 8 units a day and 36 a calendar year, and a flat rate for the birth. More time needs a reason it's medically necessary."
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'support',
				label: 'Doula support, per 15 minutes',
				code: 'T1032 U1',
				detail: 'Before or after the birth. Up to 8 units a day and 36 a calendar year.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 36,
				cents: { all: 2500 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery',
				code: 'T1033 U3',
				detail: 'Billed after the birth. 1 in a pregnancy.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 150_000 }
			},
			{
				id: 'counseling',
				label: 'Counseling, per 15 minutes',
				code: 'T1032 U2',
				detail: 'Before a pregnancy, or after a loss or a termination, apart from birth care. The same limits.',
				unit: '15-minute unit',
				units: '15-minute units',
				isCounted: false,
				cents: { all: 2500 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy in a calendar year',
		caption: 'Rates in effect since January 1, 2026',
		sources: [
			source(
				'https://www.hca.nm.gov/sites/default/files/rf/Fee%20for%20Service/Proposed%20Fee%20Schedules%20or%20Rates/Proposed%20Reproductive%20Health%20Benefits%20Rates',
				'Reproductive Health and Child Specific Benefits Rates, effective 1/1/2026'
			),
			source('https://www.medicaid.gov/medicaid/spa/downloads/NM-24-0004.pdf', 'New Mexico State Plan Amendment 24-0004, Doula and Lactation Provider Services')
		],
		updated: CHECKED
	},
	{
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
		maximumLabel: 'Most you can bill for one pregnancy (8 visits and the birth)',
		caption: 'Fee-for-service rates in effect since March 1, 2024',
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
			source('https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Fee_Schedule.xlsx', 'Doula fee schedule', '2026-12-10'),
			source('https://www.emedny.org/ProviderManuals/DOULA/PDFS/Doula_Policy_Guidelines.pdf', 'Doula Services Policy Manual', '2026-12-10'),
			source(
				'https://healthweb-back.health.ny.gov/health_care/medicaid/program/doula/docs/2024/benefit_overview.pdf',
				'NYS Medicaid Benefit for Doula Services',
				'2026-12-10'
			),
			source(
				'https://nyc-laws.readthedocs.io/en/latest/nycadmincode/t02/c02/',
				'New York City Administrative Code, section 2-202, Division into boroughs',
				'2026-12-10'
			),
			source('https://www.emedny.org/ProviderManuals/Doula/PDFS/Doula_Billing_Guidelines.pdf', 'Doula Services Professional Billing Guidelines', '2026-12-10')
		],
		updated: '2026-12-10'
	},
	{
		code: 'NC',
		status: 'no-benefit',
		intro: [
			"North Carolina Medicaid doesn't pay doulas. Senate Bill 463, filed in 2025, would have it cover doula care."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://www.ncleg.gov/FindYourLegislators', 'the North Carolina General Assembly'),
		sources: [source('https://www.ncleg.gov/BillLookUp/2025/S463', 'Senate Bill 463, Medicaid Coverage for Doula Services, 2025-2026 Session')],
		updated: CHECKED
	},
	{
		code: 'ND',
		status: 'no-benefit',
		intro: [
			"North Dakota Medicaid doesn't pay doulas. House Bill 1464, which would have paid for doula care after the birth, passed the House in 2025 and failed in the Senate on April 4, 2025."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://ndlegis.gov/contact-my-legislators', 'the North Dakota Legislative Assembly'),
		sources: [source('https://ndlegis.gov/assembly/69-2025/regular/bill-actions/ba1464.html', 'HB 1464 actions, 69th Legislative Assembly')],
		updated: CHECKED
	},
	{
		code: 'OH',
		status: 'fee-schedule',
		intro: [
			'Ohio Medicaid has paid certified doulas since October 2024: 48 units of 15 minutes before and after the birth, and the birth, however long labor lasts.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'support',
				label: 'Before and after the birth, per 15 minutes',
				code: 'T1032',
				detail: 'Up to 48 units, 12 hours. More need approval first.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 48,
				cents: { all: 1250 }
			},
			{
				id: 'birth',
				label: 'Birth',
				code: 'T1033',
				detail: 'However long labor lasts. Once in 10 months.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 60_000 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy (48 units and the birth)',
		caption: "Fee-for-service rates in Ohio Medicaid's January 2026 services overview",
		sources: [
			source(
				'https://dam.assets.ohio.gov/image/upload/medicaid.ohio.gov/Families%2C%20Individuals/Programs/MISP/MISP_Services_Overview_V_2.0_FINAL_1.22.2026.pdf',
				'Maternal and Infant Support Program services overview, January 22, 2026'
			),
			source(
				'https://codes.ohio.gov/assets/laws/administrative-code/authenticated/5160/0/8/5160-8-43_20251001.pdf',
				'Ohio Administrative Code 5160-8-43, Doula services'
			)
		],
		updated: CHECKED
	},
	{
		code: 'OK',
		status: 'fee-schedule',
		intro: [
			'SoonerCare, Oklahoma Medicaid, has paid doulas since July 1, 2023: up to 8 visits before and after the birth, each at least 60 minutes, and the birth. It pays a share of what it pays a physician: 40% for a visit or a cesarean, and 65% for any other birth.',
			"These are the dollar amounts the Oklahoma Health Care Authority proposed when the benefit started in 2023. Its fee schedule doesn't list a doula rate, and physician rates have changed since, so ask the Authority before you count on them. The birth is priced by how the baby is born, so there's no calculator here."
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'visit',
				label: 'Visit before or after the birth',
				code: '59899 HD',
				detail: 'Up to 8, each at least 60 minutes.',
				unit: 'visit',
				units: 'visits',
				max: 8,
				cents: { all: 6445 }
			},
			{ id: 'vaginal', label: 'Birth, vaginal delivery', code: '59409 HD', unit: 'birth', units: 'births', max: 1, cents: { all: 46_855 } },
			{ id: 'cesarean', label: 'Birth, cesarean delivery', code: '59514 HD', unit: 'birth', units: 'births', max: 1, cents: { all: 32_545 } },
			{
				id: 'vbac',
				label: 'Birth, vaginal delivery after a previous cesarean',
				code: '59612 HD',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 52_778 }
			},
			{
				id: 'cesarean-after-trial',
				label: 'Birth, cesarean after trying a vaginal delivery after a previous cesarean',
				code: '59620 HD',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 54_650 }
			}
		],
		hasCalculator: false,
		caption: 'Rates the Oklahoma Health Care Authority proposed for July 1, 2023',
		sources: [
			source(
				'https://oklahoma.gov/content/dam/ok/en/okhca/docs/about/boards-and-committees/sparc/2023/SPARC%20Agenda%20and%20Briefs%2006-21-2023.pdf',
				'State Plan Amendment Rate Committee agenda and briefs, June 21, 2023', REREAD
			),
			source('https://www.medicaid.gov/medicaid/spa/downloads/OK-23-0014.pdf', 'Oklahoma State Plan Amendment 23-0014', REREAD),
			source('https://oklahoma.gov/ohca/providers/types/prenatal-and-perinatal-services/doula.html', 'Oklahoma Health Care Authority, Doula Services', REREAD)
		],
		updated: REREAD
	},
	{
		code: 'OR',
		status: 'fee-schedule',
		intro: [
			'The Oregon Health Plan pays a package for each pregnancy: 2 visits before the birth, 2 after, and the birth. It pays for up to 4 more visits, any time up to 12 months after the pregnancy ends.',
			"If you can't do the whole package, you bill the birth and each visit separately. The table has those rates, and the calculator adds up the package."
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'package',
				label: 'The package: 4 visits and the birth',
				code: 'T1033 HD',
				detail: 'Billed once, after the birth.',
				unit: 'package',
				units: 'packages',
				max: 1,
				cents: { all: 150_500 }
			},
			{
				id: 'additional',
				label: 'Additional visit',
				code: 'T1033',
				detail: 'Up to 4 more than the package, before or after the birth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Visits beyond the package',
				max: 4,
				cents: { all: 21_500 }
			},
			{
				id: 'birth-only',
				label: 'The day of the birth only, without the package',
				code: 'T1033 22',
				unit: 'birth',
				units: 'births',
				isCounted: false,
				cents: { all: 64_500 }
			},
			{
				id: 'visit-only',
				label: 'A visit, without the package',
				code: 'T1033',
				detail: 'Up to 2 before and 2 after the birth.',
				unit: 'visit',
				units: 'visits',
				isCounted: false,
				cents: { all: 21_500 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy (the package and 4 more visits)',
		caption: 'Fee-for-service rates in the January 2025 billing guide',
		sources: [
			source('https://www.oregon.gov/oha/HSD/OHP/Tools/Doula-Billing-Guide.pdf', 'Birth Doula Fee-for-Service (Open Card) Billing Guide, January 2025')
		],
		updated: CHECKED
	},
	{
		code: 'PA',
		status: 'fee-schedule',
		intro: [
			'Pennsylvania Medical Assistance has paid certified perinatal doulas since January 1, 2025, in fee-for-service and managed care: up to 12 visits a calendar year before and after the birth, each at least 30 minutes, and the birth.',
			"A fee-for-service client needs a doula services recommendation form, signed by a physician or another licensed practitioner, before the first visit."
		],
		notice: 'The managed care plans have to cover the same services, at a minimum. The rate a plan pays is in its contract with you.',
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Prenatal visit',
				code: 'T1032 U7',
				detail: 'At least 30 minutes. The first one is in person. 12 visits a calendar year, before and after the birth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Prenatal visits',
				max: 12,
				cents: { all: 10_000 }
			},
			{
				id: 'postpartum',
				label: 'Postpartum visit',
				code: 'T1032 U8',
				detail: 'At least 30 minutes. The first one is in person. 12 visits a calendar year, before and after the birth.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Postpartum visits',
				max: 12,
				cents: { all: 10_000 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery',
				code: 'T1033',
				detail: 'In person. 1 in a pregnancy.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 100_000 }
			},
			{
				id: 'other',
				label: 'Other doula services',
				code: 'T1032 U9',
				detail: 'Fertility and pre-conception counseling, or support after a pregnancy loss, infant loss or abortion. 2 a calendar year.',
				unit: 'visit',
				units: 'visits',
				isCounted: false,
				cents: { all: 17_500 }
			}
		],
		pools: [{ ids: ['prenatal', 'postpartum'], max: 12, units: 'visits' }],
		caption: 'Fee-for-service rates in effect since January 1, 2025',
		sources: [
			source(
				'https://www.pa.gov/content/dam/copapwp-pagov/en/dhs/documents/docs/publications/documents/forms-and-pubs-omap/mab2024122309.pdf',
				'Medical Assistance Bulletin 13-25-01 and others, Coverage of and Payment for Doula Services'
			)
		],
		updated: CHECKED
	},
	{
		code: 'RI',
		status: 'fee-schedule',
		intro: [
			'Rhode Island Medicaid pays for 3 visits before the birth, the birth, and 3 visits after, each visit at least 60 minutes, and no more than $1,500 a pregnancy. A visit or birth you didn\'t bill can be billed as a visit after the birth instead.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'prenatal',
				label: 'Prenatal visit',
				code: 'S9445',
				detail: 'At least 60 minutes. Up to 3.',
				unit: 'visit',
				units: 'visits',
				countLabel: 'Prenatal visits',
				max: 3,
				cents: { all: 10_000 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery',
				code: '59510',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 90_000 }
			},
			{
				id: 'postnatal',
				label: 'Postnatal visit',
				code: 'S9446',
				detail: "At least 60 minutes. Up to 3, or up to 7 if you didn't bill the other visits or the birth.",
				unit: 'visit',
				units: 'visits',
				countLabel: 'Postnatal visits',
				max: 7,
				cents: { all: 10_000 }
			}
		],
		pools: [{ ids: ['prenatal', 'birth', 'postnatal'], max: 7, units: 'payments' }],
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in the July 2023 Doula Services Manual',
		sources: [
			source(
				'https://eohhs.ri.gov/sites/g/files/xkgbur226/files/2023-07/Doula%20Services%20Manual%20July%202023%20V1.2_0.pdf',
				'Doula Services Manual, July 2023'
			),
			source('https://www.medicaid.gov/medicaid/spa/downloads/RI-21-0013.pdf', 'Rhode Island State Plan Amendment 21-0013')
		],
		updated: CHECKED
	},
	unsettled('SC'),
	{
		code: 'SD',
		status: 'fee-schedule',
		intro: [
			"South Dakota Medicaid has paid doulas since January 1, 2025, with a referral from a physician, physician assistant, nurse practitioner or nurse midwife, up to $1,800 in a pregnancy, and more with approval first. Time before and after the birth is paid in 15-minute units, and the birth is a flat rate.",
			'The limit is in dollars, not visits, so this page has no calculator.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'support',
				label: 'Doula support, per 15 minutes',
				code: 'T1032',
				detail: 'Before or after the birth, including care coordination.',
				unit: '15-minute unit',
				units: '15-minute units',
				cents: { all: 1732 }
			},
			{ id: 'birth', label: 'Labor and delivery, per day', code: 'T1033', detail: '1 in a pregnancy.', unit: 'birth', units: 'births', max: 1, cents: { all: 61_601 } }
		],
		hasCalculator: false,
		caption: 'Rates in effect since July 1, 2026',
		sources: [
			source('https://dss.sd.gov/medicaid/providers/feeschedules/', 'South Dakota Medicaid fee schedules (Doula Services, in the interactive fee schedule view)'),
			source('https://dss.sd.gov/docs/medicaid/providers/billingmanuals/Professional/Doula_Services.pdf', 'Doula Services billing manual'),
			source('https://www.medicaid.gov/medicaid/spa/downloads/SD-24-0017.pdf', 'South Dakota State Plan Amendment 24-0017')
		],
		updated: CHECKED
	},
	{
		code: 'TN',
		status: 'no-benefit',
		intro: [
			"TennCare doesn't pay doulas. A 2025 bill to add them, SB 44, passed the Senate only after the TennCare part was replaced with a doula certification process."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://wapp.capitol.tn.gov/apps/FindMyLegislator/', 'the Tennessee General Assembly'),
		sources: [source('https://wapp.capitol.tn.gov/apps/BillInfo/Default.aspx?BillNumber=SB0044&GA=114', 'SB 44, 114th General Assembly')],
		updated: CHECKED
	},
	{
		code: 'TX',
		status: 'no-benefit',
		intro: [
			"Texas Medicaid doesn't pay doulas. HB 1201, a 2025 pilot, passed the House and stopped in a Senate committee, and HB 538 was filed on November 9, 2026, for the 2027 session."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://wrm.capitol.texas.gov/', 'the Texas Legislature'),
		sources: [
			source('https://capitol.texas.gov/BillLookup/History.aspx?LegSess=89R&Bill=HB1201', 'History for HB 1201, 89th Legislature'),
			source('https://capitol.texas.gov/BillLookup/History.aspx?LegSess=90R&Bill=HB538', 'History for HB 538, 90th Legislature')
		],
		updated: CHECKED
	},
	{
		code: 'UT',
		status: 'fee-schedule',
		intro: [
			'Utah Medicaid has paid doulas since April 1, 2026, after SB 284 in 2025. Time during the pregnancy and after the birth is paid in 15-minute units, up to 32 units a year, and the birth is a flat rate, once a year.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'support',
				label: 'Doula support, per 15 minutes',
				code: 'T1032',
				detail: 'During the pregnancy or after the birth. Up to 32 units a year, which is 8 hours.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 32,
				cents: { all: 1159 }
			},
			{ id: 'birth', label: 'Labor support, per day', code: 'T1033', detail: '1 a year.', unit: 'birth', units: 'births', max: 1, cents: { all: 83_428 } }
		],
		maximumLabel: 'Most you can bill in a year',
		caption: 'Rates in effect since April 1, 2026',
		sources: [
			source('https://stplan.dhhs.utah.gov/lookup/CoverageLookup.php', 'Coverage and Reimbursement Code Lookup, Doula (PAC 180)'),
			source('https://le.utah.gov/Session/2025/bills/enrolled/SB0284.pdf', 'S.B. 284, Medicaid Doula Services, 2025')
		],
		updated: CHECKED
	},
	{
		code: 'VT',
		status: 'not-yet-live',
		intro: [
			'Act 50 of 2025 has Vermont Medicaid pay certified community-based perinatal doulas. Act 120 of 2026 moved the start to July 1, 2027, or whenever the federal government approves the change to the state plan, if that comes later.'
		],
		regions: ONE_REGION,
		services: [],
		sources: [
			source('https://legislature.vermont.gov/Documents/2026/Docs/ACTS/ACT050/ACT050%20As%20Enacted.pdf', 'Act 50 (S.53), as enacted'),
			source('https://legislature.vermont.gov/Documents/2026/Docs/ACTS/ACT120/ACT120%20As%20Enacted.pdf', 'Act 120 (H.611), as enacted')
		],
		updated: CHECKED
	},
	{
		code: 'VA',
		status: 'fee-schedule',
		intro: [
			'Virginia Medicaid has paid community doulas since 2022. Since July 1, 2026, it pays for up to 4 visits before the birth, 6 in the 12 months after, and the birth. Visits are paid in 15-minute units: up to 6 units for the first visit before the birth, and up to 4 for every other visit.',
			'You bill each code with the HD modifier. There are 2 payments of $50 after the birth: one when the client sees an obstetric clinician, and one when the baby sees a pediatric clinician.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'initial',
				label: 'First visit before the birth, per 15 minutes',
				code: '99600 HD',
				detail: 'Up to 6 units.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'The first visit before the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 6,
				cents: { all: 1499 }
			},
			{
				id: 'prenatal',
				label: 'Other visits before the birth, per 15 minutes',
				code: '59425 HD',
				detail: 'Up to 3 visits of 4 units each.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Other visits before the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 12,
				cents: { all: 1499 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery',
				code: '59409 or 59514 with HD',
				detail: 'The same rate for a vaginal or a cesarean birth.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 35_000 }
			},
			{
				id: 'postpartum',
				label: 'Visits after the birth, per 15 minutes',
				code: '59430 HD',
				detail: 'Up to 6 visits of 4 units each.',
				unit: '15-minute unit',
				units: '15-minute units',
				countLabel: 'Visits after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 24,
				cents: { all: 1499 }
			},
			{
				id: 'incentive',
				label: 'Payment after the birth',
				code: '99199 HD',
				detail: 'Up to 2: one for the client, one for the baby.',
				unit: 'payment',
				units: 'payments',
				max: 2,
				cents: { all: 5000 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Fee-for-service rates in effect since 2022',
		sources: [
			source('https://www.medicaid.gov/medicaid/spa/downloads/VA-26-0006.pdf', 'Virginia State Plan Amendment 26-0006, Updates to Doula Coverage', REREAD),
			source('https://www.dmas.virginia.gov/media/cptcodes/cptmedical3.csv', 'DMAS CPT procedure fee file, part 3 (the rows marked Doula)', REREAD),
			source('https://www.dmas.virginia.gov/media/cptcodes/cptmedical4.csv', 'DMAS CPT procedure fee file, part 4 (the rows marked Doula)', REREAD)
		],
		updated: REREAD
	},
	{
		code: 'WA',
		status: 'fee-schedule',
		intro: [
			'Apple Health, Washington Medicaid, pays for a prenatal intake visit, the birth, and up to 20 hours of visits before and after the birth, billed in 15-minute units.'
		],
		regions: ONE_REGION,
		services: [
			{
				id: 'intake',
				label: 'Prenatal intake visit',
				code: '59899 U1',
				detail: '1 in a pregnancy.',
				unit: 'prenatal intake visit',
				units: 'prenatal intake visits',
				max: 1,
				cents: { all: 75_000 }
			},
			{
				id: 'birth',
				label: 'Labor and delivery support',
				code: 'T1033',
				detail: '1 in a pregnancy.',
				unit: 'birth',
				units: 'births',
				max: 1,
				cents: { all: 75_000 }
			},
			{
				id: 'visits',
				label: 'Prenatal and postpartum visits, per 15 minutes',
				code: 'T1032',
				detail: 'Up to 80 units, 20 hours, in a pregnancy. 6 of the 80 are kept for after the birth.',
				unit: 'unit',
				units: 'units',
				countLabel: 'Time before and after the birth, in 15-minute units',
				countHint: '4 units is an hour',
				max: 80,
				cents: { all: 2500 }
			}
		],
		maximumLabel: 'Most you can bill for one pregnancy',
		caption: 'Rates in effect since January 1, 2025',
		sources: [
			source('https://www.hca.wa.gov/assets/billers-and-providers/birth-doula-services-20250101.xlsx', 'Birth doula services fee schedule, effective January 1, 2025'),
			source('https://www.hca.wa.gov/assets/billers-and-providers/birth-doula-services-bg-20260701.pdf', 'Birth Doula Services Billing Guide, July 1, 2026')
		],
		updated: CHECKED
	},
	{
		code: 'WV',
		status: 'no-benefit',
		intro: [
			"West Virginia Medicaid doesn't pay doulas. Senate Bill 470, introduced in 2026, would have it cover doula care. It went to committee."
		],
		regions: ONE_REGION,
		services: [],
		sources: [source('https://www.wvlegislature.gov/Bill_Text_HTML/2026_SESSIONS/RS/bills/sb470%20intr.htm', 'Senate Bill 470, 2026 Regular Session, introduced')],
		updated: CHECKED
	},
	{
		code: 'WI',
		status: 'no-benefit',
		intro: [
			"Wisconsin Medicaid doesn't pay for doula care as a benefit of its own, the Department of Health Services told a news fact check in April 2026. The governor proposed it in the 2025-27 budget, and it didn't take effect."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://maps.legis.wisconsin.gov/', 'the Wisconsin State Legislature'),
		sources: [
			source(
				'https://civicmedia.us/news/2026/04/10/are-doula-services-covered-under-wisconsin-medicaid',
				'Are doula services covered under Wisconsin Medicaid? (Civic Media, April 10, 2026)'
			)
		],
		updated: CHECKED
	},
	{
		code: 'WY',
		status: 'no-benefit',
		intro: [
			"Wyoming Medicaid doesn't pay doulas, a 2025 report from the Legislative Service Office to an interim committee says."
		],
		regions: ONE_REGION,
		services: [],
		findLegislator: legislature('https://wyoleg.gov/Legislators/Find', 'the Wyoming Legislature'),
		sources: [
			source(
				'https://wyoleg.gov/InterimCommittee/2025/10-202506235-04LSOReviewofStrategiestoImproveMaternalHealthCareAccess',
				'Review of Strategies to Improve Maternal Health Care Access, Legislative Service Office, 2025'
			)
		],
		updated: CHECKED
	}
];

export const STATE_FEES: StateFees[] = checkStates(STATES, CALCULATOR_STATE_SLUGS);
