/*
 * The lines are hostile on purpose: a long doula name, a long Client name,
 * and a payer name too wide for a narrow screen.
 */
import { jsonResponse } from '#lib/testResponse.js';
import { chargeRule, otherZipsRule, regionRule } from '#testing/claimRules.js';
import { billsMedicaid, practiceSession, type RouteFixture } from '../../../../../../routeFixture.js';
import type { ClaimDraft, ClaimLine } from '../claim.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './+page.svelte';

const clientDisplayName = 'Anne-Marie Ochieng-Whitfield';

const longDoula = 'Persephone Abernathy-Castellanos of the Finger Lakes';

const line = (index: number, overrides: Partial<ClaimLine> = {}): ClaimLine => ({
	lineId: `line-${index}`,
	visitId: `visit-${index}`,
	serviceDate: `2027-03-0${index}`,
	serviceId: 'perinatal',
	procedureCode: 'T1032',
	modifiers: [],
	units: 1,
	placeOfService: '12',
	diagnosisCode: 'Z32.2',
	renderingStaffId: 'staff-1',
	renderingName: longDoula,
	renderingNpi: '1245319599',
	minutes: 45,
	payerId: 'ny-medicaid',
	payerName: 'New York Medicaid',
	region: 'rest-of-state',
	regionPlace: '14604',
	rateCents: 8437,
	expectedCents: 8437,
	chargeCents: 12_000,
	rateEffectiveFrom: '2024-03-01',
	limits: [
		{ kind: 'count', max: 8, per: 'pregnancy' },
		{ kind: 'count', max: 1, per: 'day' },
		{ kind: 'minimum-minutes', min: 30 }
	],
	timelyBy: '2027-06-08',
	daysLeft: 80,
	ruleIds: ['N6', 'N8', 'N29'],
	...overrides
});

export const draft: ClaimDraft = {
	claimId: 'claim-1',
	engagementId: 'engagement-1',
	versionId: 'version-1',
	version: 1,
	patientControlNumber: 'PCN-1',
	createdAt: '2027-03-09T15:00:00Z',
	frequencyCode: '1',
	status: 'draft',
	lines: [
		line(1),
		line(2, { serviceId: 'birth', asksAttestation: true, procedureCode: 'T1033', placeOfService: '21', rateCents: 67_500, expectedCents: 67_500, chargeCents: undefined, minutes: undefined,
			exceptionOptions: [{ id: 'illness', label: 'Illness' }, { id: 'emergency', label: 'Emergency' }, { id: 'precipitous_birth', label: 'Precipitous birth' }] }),
		line(3, { expectedCents: undefined, rateCents: undefined, daysLeft: undefined, timelyBy: undefined })
	],
	problems: [
		{ code: 'enrollment_not_live', text: 'Your Practice has no live claims enrollment with New York Medicaid yet', overridable: false },
		{ code: 'no_charge', text: 'Your Practice has no charge for T1033. An Owner or Admin sets it in Settings, Claim charges', overridable: false },
		{ code: 'birth_attestation_missing', text: `${longDoula} has not attested that a licensed practitioner attended the birth`, lineId: 'line-2', overridable: false }
	],
	warnings: ['Your charge for T1032 is below the New York Medicaid rate, so the payer may pay only your charge'],
	enrollmentPending: true,
	rules: [regionRule, otherZipsRule, chargeRule],
	claimStatus: {
		canVoid: false,
		state: 'not_sent',
		label: 'Not sent',
		reason: '',
		action: { code: 'send', text: 'Send the Claim' },
		deadline: { label: 'Send by', date: '2027-06-08' },
		expectedCents: 8437
	}
};

export const readyDraft: ClaimDraft = { ...draft, lines: [line(1)], problems: [], warnings: [], enrollmentPending: false };

export const unanswered: ClaimDraft = {
	...readyDraft,
	problems: [
		{
			code: 'payer_not_confirmed',
			text: 'Coverage on 2027-03-01 could not be confirmed because the eligibility check did not answer',
			lineId: 'line-1',
			overridable: true
		}
	]
};

export const withoutRemittance: ClaimDraft = {
	...readyDraft,
	problems: [
		{
			code: 'remittance_not_live',
			text: 'Your Practice has no live remittance enrollment with HIP / EmblemHealth, so payment details will not come back to DoulaCloud',
			overridable: true
		}
	]
};

export const notSent: ClaimDraft = {
	...readyDraft,
	status: 'frozen',
	submission: {
		status: 'not_sent',
		requestedAt: '2027-03-20T16:00:00Z',
		requestedByName: longDoula,
		notSentReasons: ['The billing provider address needs a nine-digit ZIP code', 'The rendering provider NPI is not valid for this payer'],
		timelyBy: '2027-06-08',
		canSendAgain: false,
		eligibilityOverriddenByName: longDoula
	}
};

export const withPayer: ClaimDraft = {
	...readyDraft,
	status: 'frozen',
	submission: { status: 'sent', requestedAt: '2027-03-20T16:00:00Z', canSendAgain: false },
	claimStatus: {
		canVoid: false,
		state: 'with_payer',
		label: 'With New York Medicaid',
		since: 'Mar 20, 2027',
		reason: 'The payer has the Claim and has not paid it yet.',
		action: { code: 'check_status', text: 'Check status' },
		expectedCents: 8437
	}
};

export const paidInPart: ClaimDraft = {
	...withPayer,
	claimStatus: {
		canVoid: false,
		state: 'paid_in_part',
		label: 'Paid in part ($50.00 of $84.37)',
		reason: 'The payer counts this service as part of another service it already paid.',
		action: { code: 'correct', text: 'Correct and send again' },
		deadline: { label: 'Correct by', date: '2027-05-17' },
		correctionsLeft: 2,
		paidCents: 5000,
		expectedCents: 8437
	}
};

export const paidByLine: ClaimDraft = {
	...paidInPart,
	lines: [
		line(1, { paid: { paidCents: 8437, compared: 'as_expected', reasons: [] } }),
		line(2, { paid: { paidCents: 0, compared: 'paid_less', differenceCents: 8437, reasons: ['The most this program pays for this service has been reached.'] } }),
		line(3, { chargeCents: 8437, paid: { paidCents: 8437, compared: 'cannot_tell', reasons: [] } }),
		line(4, { chargeCents: 9000, paid: { paidCents: 9000, compared: 'paid_more', differenceCents: 563, atLeast: true, reasons: [] } }),
		line(5, { paid: { paidCents: 8000, clientCents: 437, compared: 'as_expected', reasons: [] } })
	]
};

export const correctionDraft: ClaimDraft = {
	...readyDraft,
	version: 2,
	frequencyCode: '7',
	correction: { ofVersion: 1, placesOfService: ['02', '10', '12', '21', '77'], diagnoses: ['Z32.2', 'Z32.3'], namedField: 'units', namedBecause: 'The payer counts this service as part of another service it already paid.' },
	claimStatus: {
		canVoid: false,
		state: 'not_sent',
		label: 'Not sent',
		reason: '',
		action: { code: 'send', text: 'Send the correction' },
		deadline: { label: 'Correct by', date: '2027-05-17' },
		correctionsLeft: 2,
		expectedCents: 8437
	}
};

export const deniedDraft: ClaimDraft = { ...correctionDraft, frequencyCode: '1' };

export const noDecision: ClaimDraft = {
	...withPayer,
	claimStatus: {
		canVoid: false,
		state: 'not_paid',
		label: 'Not paid',
		reason: 'The time limit for filing has passed. Check status to find out if the payer denied this Claim or paid it at $0.00.',
		action: { code: 'check_status', text: 'Check status' },
		deadline: { label: 'Correct by', date: '2027-05-17' },
		correctionsLeft: 2,
		paidCents: 0,
		expectedCents: 8437
	}
};

export const noAnswer: ClaimDraft = {
	...noDecision,
	claimStatus: { ...noDecision.claimStatus, reason: `${noDecision.claimStatus.reason} Last checked Mar 20, 2027. Finalized: Answered.`, canRecordAnswer: true }
};

export const takesNoCheck: ClaimDraft = {
	...noDecision,
	claimStatus: {
		...noDecision.claimStatus,
		reason: 'The time limit for filing has passed. Ask HIP / EmblemHealth if it denied this Claim or paid it at $0.00. It takes no status checks from DoulaCloud.',
		action: undefined,
		canRecordAnswer: true
	}
};

export const spokenDenied: ClaimDraft = {
	...noAnswer,
	claimStatus: {
		...noDecision.claimStatus,
		reason: 'The time limit for filing has passed.',
		action: { code: 'correct', text: 'Correct and send again' },
		canRecordAnswer: true,
		canCheckStatus: true
	},
	spokenAnswers: [
		{ givenBy: 'phone', answer: 'denied', spokeTo: 'Dana at the call center', answeredOn: '2027-03-21', reference: 'CALL-778', recordedByName: longDoula, recordedOn: '2027-03-22', replaced: false }
	]
};

export const spokenReplaced: ClaimDraft = {
	...paidInPart,
	claimStatus: { ...paidInPart.claimStatus, canVoid: true, label: 'Paid in part ($0.00 of $84.37)', paidCents: 0 },
	spokenAnswers: [
		{ givenBy: 'phone', answer: 'paid_at_zero', spokeTo: 'Lee', answeredOn: '2027-03-24', recordedByName: longDoula, recordedOn: '2027-03-24', replaced: true, sentSince: { on: '2027-03-25', status: 'Finalized: Paid at zero' } },
		{ givenBy: 'phone', answer: 'denied', spokeTo: 'Dana', answeredOn: '2027-03-22', recordedByName: longDoula, recordedOn: '2027-03-22', replaced: true },
		{ givenBy: 'phone', answer: 'denied', spokeTo: 'Dana', answeredOn: '2027-03-21', recordedByName: longDoula, recordedOn: '2027-03-21', replaced: true, sentSince: { on: '2027-03-22', paidCents: 0 } }
	]
};

export const voidable: ClaimDraft = { ...paidInPart, claimStatus: { ...paidInPart.claimStatus, canVoid: true } };

const doulaChange = { paidName: 'Maya Chen', paidNpi: '1999999984', nowName: longDoula, nowNpi: '1245319599' };

export const paidUnderAnotherDoula: ClaimDraft = {
	...voidable,
	lines: [line(1, { renderingName: 'Maya Chen', renderingNpi: '1999999984', doulaChange }), line(2)],
	claimStatus: {
		...voidable.claimStatus,
		reason: `${paidInPart.claimStatus.reason} New York Medicaid takes a change of Doula or NPI on a paid Claim only as a new Claim. Withdraw this Claim first.`,
		action: undefined,
		deadline: undefined,
		correctionsLeft: undefined
	}
};

export const correctionHeldForDoula: ClaimDraft = {
	...correctionDraft,
	lines: [line(1, { sentUnderName: 'Maya Chen', doulaChange })],
	correction: { ...correctionDraft.correction!, withdrawForDoula: true },
	claimStatus: {
		...correctionDraft.claimStatus,
		state: 'cannot_send_again',
		label: "Can't be sent",
		reason: 'New York Medicaid takes a change of Doula or NPI on a paid Claim only as a new Claim. Drop this correction and withdraw the Claim first.',
		action: undefined,
		deadline: undefined,
		correctionsLeft: undefined
	}
};

export const withdrawalRefused: ClaimDraft = {
	...voidable,
	refusedWithdrawals: [
		{ sentOn: '2027-03-24', sentByName: longDoula, answeredOn: '2027-03-25', payerSays: 'Original reference number is missing or is not valid for this claim' },
		{ sentOn: '2027-03-21', sentByName: longDoula, answeredOn: '2027-03-22', payerSays: 'Claim not on file' }
	]
};

export const withdrawn: ClaimDraft = {
	...withPayer,
	version: 2,
	frequencyCode: '8',
	claimStatus: {
		state: 'voided',
		label: 'Withdrawn',
		reason: 'You withdrew this Claim on Mar 21, 2027, and the payer accepted the withdrawal.',
		expectedCents: 8437,
		canVoid: false
	}
};

export const notAccepted: ClaimDraft = {
	...withPayer,
	claimStatus: {
		canVoid: false,
		state: 'not_accepted',
		label: 'Not accepted',
		reason: 'Subscriber ID is not on file',
		action: { code: 'refile', text: 'Fix it and file again' },
		deadline: { label: 'Send by', date: '2027-06-08' },
		expectedCents: 8437
	}
};

export const payerMoved: ClaimDraft = {
	...notAccepted,
	nextPayers: [
		{ payerId: 'mmc-ny-fidelis', payerName: 'Fidelis Care', serviceDates: ['2027-03-01', '2027-03-02'], withdrawFirst: false },
		{ payerId: 'mmc-ny-metroplus', payerName: 'MetroPlusHealth Community Health Plan of Greater New York', serviceDates: ['2027-03-03'], withdrawFirst: false }
	]
};

export const correctionMoved: ClaimDraft = {
	...correctionDraft,
	lines: [line(1, { sentUnderName: 'Maya Chen' })],
	problems: [{ code: 'payer_changed', text: 'Payer on Mar 1, 2027: Fidelis Care', lineId: 'line-1', overridable: false }],
	nextPayers: [{ payerId: 'mmc-ny-fidelis', payerName: 'Fidelis Care', serviceDates: ['2027-03-01'], withdrawFirst: true }]
};

export const noPayerToSend: ClaimDraft = {
	...notAccepted,
	lines: [line(1), line(2), line(3, { renderingHasLeft: true })],
	removable: {
		visits: [
			{ serviceDate: '2027-03-01', payerKind: 'tricare' },
			{ serviceDate: '2027-03-02', payerKind: 'medicaid_ffs', payerName: 'Pennsylvania Medical Assistance' },
			{ serviceDate: '2027-03-03' }
		],
		withdrawFirst: false
	}
};

export const departedBirth: ClaimDraft = {
	...readyDraft,
	lines: [line(1, { serviceId: 'birth', asksAttestation: true, procedureCode: 'T1033', renderingHasLeft: true })],
	problems: [
		{
			code: 'birth_attestation_missing',
			text: `${longDoula} is no longer on Staff and did not attest that a licensed practitioner attended the birth on Mar 1, 2027, so it cannot be billed`,
			lineId: 'line-1',
			overridable: false
		}
	],
	warnings: [`Certification Statement not checked: ${longDoula} is no longer on Staff`]
};

export const closed: ClaimDraft = {
	...notAccepted,
	lines: [line(1, { nowOnClaimId: 'claim-2' })],
	claimStatus: { canVoid: false, state: 'closed', label: 'Closed', reason: 'Subscriber ID is not on file', expectedCents: 8437 }
};

export const closedByRemoval: ClaimDraft = { ...closed, lines: [line(1, { isRemoved: true })] };

export const stillPaidElsewhere: ClaimDraft = {
	...draft,
	lines: [line(1, { paidOnClaimId: 'claim-0' })],
	problems: [{ code: 'visit_still_paid', text: 'The payer has not accepted the withdrawal of an earlier Claim for this Visit', lineId: 'line-1', overridable: false }]
};

export const onSuperbill: ClaimDraft = { ...withdrawalRefused, lines: [line(1, { isOnSuperbill: true })] };

export const paidNoPayerToSend: ClaimDraft = {
	...voidable,
	removable: { visits: [{ serviceDate: '2027-03-01', payerKind: 'tricare' }], withdrawFirst: true }
};

export const sendFailed: ClaimDraft = {
	...notSent,
	submission: { status: 'failed', requestedAt: '2027-03-20T16:00:00Z', canSendAgain: true }
};

const paperReasons = [
	{ code: '2', label: 'A court case', show: 'The court order or other court papers', days: 30, dateLabel: 'Day the case let you send the Claim', onPaper: true, attach: true },
	{ code: '3', label: 'The state told you to hold the Claim', show: 'The notice from the state rate setting or policy office', days: 30, dateLabel: "Date of the state's notice", onPaper: true, attach: true },
	{ code: '7', label: 'Medicare or another insurer decided late', show: "The other insurer's explanation of benefits", days: 30, dateLabel: "Date of the other insurer's decision", onPaper: true, attach: true },
	{ code: '11A', label: 'A Medicaid plan paid, then took the money back', show: "The plan's notice", days: 60, dateLabel: "Date of the plan's notice", onPaper: true },
	{ code: '11B', label: 'An audit told you to withdraw a Claim and send a new one', show: 'The audit notice', days: 60, dateLabel: 'Date of the audit notice', onPaper: true, numberLabel: "Payer's number for the withdrawn Claim", number: '2707012345678901' },
	{ code: '11C', label: 'You withdrew a Claim that had the wrong member ID or NPI', show: 'A record of the day you found it', days: 60, dateLabel: 'Day you found the wrong number', onPaper: true, numberLabel: "Payer's number for the withdrawn Claim" },
	{ code: '15', label: 'A declared disaster in your county', show: 'A letter with what happened, in order, and the day you could send the Claim', days: 30, dateLabel: 'Day you could send the Claim', onPaper: true, attach: true }
];

export const lateDraft: ClaimDraft = {
	...readyDraft,
	lines: [line(1, { daysLeft: -12 })],
	claimStatus: { ...readyDraft.claimStatus, deadline: { label: '90 days ended', date: '2027-05-30' } },
	late: {
		windowDays: 90,
		endedOn: '2027-05-30',
		recordsYears: 6,
		reasons: [
			{ code: '1', label: 'You did not know the Client had Medicaid', show: 'A record of the day you learned of it', days: 30, dateLabel: 'Day you learned of it' },
			{ code: '4', label: 'Your Medicaid enrollment was approved or changed late', show: 'The approval letter', days: 30, dateLabel: 'Date of the approval letter' },
			{ code: '8', label: "The Client's eligibility was decided late or backdated", show: 'The eligibility notice', days: 30, dateLabel: 'Date of the eligibility notice' },
			{ code: '9', label: 'The payer denied or returned this Claim, and you fixed it', show: "The payer's denial or return", days: 60, answeredOn: '2027-06-01' },
			...paperReasons
		],
		paper: {
			form: 'eMedNY-150003 claim form',
			orderFrom: 'eMedNY, 1-800-343-9000',
			cover: 'eMedNY Delay Reason Code Form',
			coverUrl: 'https://www.emedny.org/HIPAA/QuickRefDocs/FOD-7001_Sub_Claims_Over_90_days_Old.pdf',
			accountField: 'Field 32',
			mailTo: [
				'eMedNY, PO Box 4601, Rensselaer, NY 12144-4601',
				'Priority or expedited: eMedNY, 327 Columbia Turnpike, Attn: Box 4601, Rensselaer, NY 12144'
			],
			answer: {
				form: 'Default ETIN Selection Form, EMEDNY-401103',
				formUrl: 'https://www.emedny.org/info/ProviderEnrollment/ProviderMaintForms/401103_ETINDFLT_Default_ETIN_Selection_Form.pdf',
				namesLabel: 'Default ETIN on the form',
				names: 'The ETIN on your Certification Statement, once it is enrolled for remittances',
				sendTo: ['eMedNY, Attn: Provider Enrollment Support, PO Box 4614, Rensselaer, NY 12144', 'Fax 518-257-4632'],
				source: 'https://www.emedny.org/info/ProviderEnrollment/ProviderMaintForms/401103_ETINDFLT_Default_ETIN_Selection_Form.pdf'
			},
			again: 'A new original form, not a photocopy'
		}
	}
};

export const answeredBeforeMailing: ClaimDraft = {
	...lateDraft,
	claimStatus: {
		...lateDraft.claimStatus,
		answerWaits: true,
		label: 'Answered by the payer',
		reason: 'Record the day you mailed this Claim to see the answer.',
		action: undefined
	},
	late: lateDraft.late && { ...lateDraft.late, reasons: paperReasons }
};

export const mailed: ClaimDraft = {
	...withPayer,
	submission: { status: 'sent', requestedAt: '2027-06-12T16:00:00Z', requestedByName: longDoula, mailedOn: '2027-06-09', recordedOn: '2027-06-12', delayReason: 'A court case', canSendAgain: false,
		mailings: [
			{
				mailingId: 'mailing-2',
				says: { mailedOn: '2027-06-09', delayReasonCode: '2', delayReason: 'A court case', delayEndedOn: '2027-05-20', recordedOn: '2027-06-12', recordedByName: longDoula },
				before: [{ mailedOn: '2027-06-08', delayReasonCode: '7', delayReason: 'Medicare or another insurer decided late', delayEndedOn: '2027-05-21', recordedOn: '2027-06-09', recordedByName: longDoula }]
			},
			{
				mailingId: 'mailing-1',
				says: { mailedOn: '2027-06-01', delayReasonCode: '2', delayReason: 'A court case', delayEndedOn: '2027-05-20', recordedOn: '2027-06-01', recordedByName: longDoula }
			}
		]
	},
	mailing: { again: true, before: lateDraft.late },
	claimStatus: { ...withPayer.claimStatus, since: 'Jun 9, 2027', reason: 'Mailed. No answer from the payer yet.' }
};

const reviewReasons = lateDraft.late?.reasons
	.filter((reason) => !reason.numberLabel)
	.map((reason) => ({ ...reason, days: 60, dateLabel: undefined, answeredOn: undefined }));

export const pastTwoYears: ClaimDraft = {
	...lateDraft,
	lines: [line(1, { daysLeft: -700 })],
	late: {
		...lateDraft.late!,
		reasons: reviewReasons ?? [],
		forReview: {
			review: 'Two Year Claim Review',
			days: 60,
			causes: [
				{ code: 'state_error', label: 'An error by the state, the county or its agent', dateLabel: "Day Medicaid's system was corrected" },
				{ code: 'court_order', label: 'A court order to pay', dateLabel: 'Date of the court order' }
			]
		}
	},
	claimStatus: {
		canVoid: false,
		state: 'not_sent',
		label: 'Not sent',
		reason: 'The last day this care could be paid for was Mar 1, 2029. The payer will deny this Claim, and the Two Year Claim Review needs that denial first.',
		action: { code: 'send', text: 'Send the Claim' },
		expectedCents: 8437,
		review: {
			name: 'Two Year Claim Review',
			for: 'A delay caused by an error of the Department of Health, a local district or another state agent, or a court order to pay',
			needs: "The payer's denial of the Claim as over two years old, and proof of the error or the order",
			days: 60,
			form: 'Provider-Payer Communications Form',
			formUrl: 'https://www.emedny.org/HIPAA/QuickRefDocs/Provider-Payer_Communications_Form.pdf',
			sendTo: [
				'New York State Department of Health, Two Year Claim Review, 1 Commerce Plaza, Room 1206, Albany, NY 12260',
				'Fax 518-473-6708',
				'pend@health.ny.gov'
			],
			askBy: ['fax', 'email', 'mail']
		}
	}
};

export const mailedInTime: ClaimDraft = { ...pastTwoYears, mailing: { lastDay: '2029-03-01', before: lateDraft.late } };

/**
Mailed before two years were up, and may have been mailed after.
*/
export const mailedPastTwoYears: ClaimDraft = { ...mailed, mailing: { lastDay: '2029-03-01', again: true, before: lateDraft.late, after: pastTwoYears.late } };

export const deniedOverTwoYears: ClaimDraft = {
	...withPayer,
	lines: [line(1, { daysLeft: -700 })],
	submission: { status: 'sent', requestedAt: '2029-03-12T16:00:00Z', requestedByName: longDoula, delayReason: "The Client's eligibility was decided late or backdated", reviewCause: 'A court order to pay', reviewCauseOn: '2029-02-01', canSendAgain: false },
	claimStatus: {
		canVoid: false,
		state: 'cannot_send_again',
		label: 'Ready for the Two Year Claim Review',
		reason: "The payer's denial is here, which the review needs. The payer got this Claim too late.",
		expectedCents: 8437,
		review: { ...pastTwoYears.claimStatus.review!, requestBy: '2029-05-19', canRecordRequest: true }
	}
};

export const reviewAsked: ClaimDraft = {
	...deniedOverTwoYears,
	reviewSteps: [{ step: 'asked', on: '2029-03-28', sentBy: 'fax', recordedByName: longDoula, recordedOn: '2029-04-01' }],
	claimStatus: {
		canVoid: false,
		state: 'with_payer',
		label: 'Two Year Claim Review asked for',
		since: 'Mar 28, 2029',
		reason: 'No answer yet.',
		expectedCents: 8437,
		review: { ...pastTwoYears.claimStatus.review!, canRecordRequest: true, canRecordAnswer: true }
	}
};

export const reviewAllowed: ClaimDraft = {
	...reviewAsked,
	reviewSteps: [{ step: 'allowed', on: '2029-04-20', recordedByName: longDoula, recordedOn: '2029-05-01' }, ...reviewAsked.reviewSteps!],
	claimStatus: {
		...reviewAsked.claimStatus,
		label: 'Two Year Claim Review allowed',
		since: undefined,
		reason: "The payer's letter is dated Apr 20, 2029. The payer's remittance will say what it pays."
	}
};

export const paperQuestion = {
	from: '2027-06-15',
	number: { name: 'TCN', digits: 16, source: 'https://www.emedny.org/ProviderManuals/AllProviders/General_Billing_Guidelines_Professional.pdf' }
};

export const awaitingPaper: ClaimDraft = { ...mailed, claimStatus: { ...mailed.claimStatus, paperAnswer: { ...paperQuestion, tooLate: 'Denied as over two years old, edit 01292' } } };

export const paidOnPaper: ClaimDraft = {
	...mailed,
	claimStatus: {
		canVoid: true,
		state: 'paid_in_part',
		label: 'Paid in part ($50.00 of $84.37)',
		reason: 'The payer paid $50.00 on Jun 25, 2027.',
		action: { code: 'correct', text: 'Correct and send again' },
		expectedCents: 8437,
		paidCents: 5000,
		paperAnswer: { ...paperQuestion, again: true }
	},
	spokenAnswers: [
		{ givenBy: 'paper', answer: 'paid', paidCents: 5000, claimNumber: '2717500012345670', spokeTo: '', answeredOn: '2027-06-25', recordedByName: longDoula, recordedOn: '2027-07-01', replaced: false },
		{ givenBy: 'paper', answer: 'denied', reason: 'Edit 00131, provider not approved for service', spokeTo: '', answeredOn: '2027-06-25', recordedByName: longDoula, recordedOn: '2027-06-30', replaced: true }
	]
};

export const paidOnPaperWithoutNumber: ClaimDraft = {
	...paidOnPaper,
	claimStatus: {
		...paidOnPaper.claimStatus,
		canVoid: false,
		action: undefined,
		reason: 'The payer paid $50.00 on Jun 25, 2027. To correct or withdraw this Claim, enter its TCN from the remittance.'
	},
	spokenAnswers: [{ ...paidOnPaper.spokenAnswers![0]!, claimNumber: undefined }]
};

export const deniedOnPaper: ClaimDraft = {
	...paidOnPaper,
	claimStatus: {
		canVoid: false,
		state: 'not_paid',
		label: 'Not paid',
		reason: 'The payer denied this Claim on Jun 25, 2027: Edit 00131, provider not approved for service.',
		expectedCents: 8437,
		paperAnswer: { ...paperQuestion, again: true }
	},
	spokenAnswers: [{ ...paidOnPaper.spokenAnswers![1]!, replaced: false }]
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Claim draft screen',
	component: Page,
	params: { practiceId: 'practice-1', engagementId: 'engagement-1', claimId: 'claim-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1/claims/claim-1',
	pageData: practiceSession(['owner'], billsMedicaid),
	// jscpd:ignore-start -- the Engagement summary every Engagement sub-route's fixture carries
	props: {
		data: {
			engagementId: 'engagement-1',
			clientId: 'client-1',
			clientName: 'Anne-Marie',
			clientDisplayName,
			status: 'active',
			createdAt: '2026-08-01T00:00:00Z',
			dueDate: '2027-03-01',
			statusMoves: ['completed']
		}
	},
	// jscpd:ignore-end
	respond: (path) => {
		if (path.endsWith('/claims/claim-1')) return jsonResponse(draft);
		throw new Error(`claim fixture: unmatched fetch path ${path}`);
	},
	readyText: `Claim for ${clientDisplayName}`,
	variants: [
		{
			name: 'The Claim draft screen, with the payer',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(withPayer);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, paid in part',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(paidInPart);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, paid line by line',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(paidByLine);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, paid nothing and no decision given',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(noDecision);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a withdrawal the payer did not accept',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(withdrawalRefused);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, paid under another Doula',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(paidUnderAnotherDoula);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a correction held because its Doula changed',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(correctionHeldForDoula);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a status check that did not settle it',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(noAnswer);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a payer that takes no status check',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(takesNoCheck);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, denied by phone',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(spokenDenied);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, an answer by phone the payer replaced',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(spokenReplaced);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, ready to send',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(readyDraft);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, past the filing window',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(lateDraft);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, answered before its mailing was recorded',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(answeredBeforeMailing);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, mailed on paper',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(mailed);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, mailed before two years were up and not recorded',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(mailedInTime);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, mailed, and past two years',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(mailedPastTwoYears);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, denied as over two years old',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(deniedOverTwoYears);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, past two years',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(pastTwoYears);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, with no live remittance enrollment',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(withoutRemittance);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, another Payer covers the Visits now',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(payerMoved);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a correction whose Doula and Payer changed',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(correctionMoved);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, no Payer DoulaCloud can send to covers the Visits now',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(noPayerToSend);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a birth by a Doula who has left',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(departedBirth);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, closed',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(closed);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a Visit an earlier Claim is still paid for',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(stillPaidElsewhere);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a refused withdrawal whose Visit is on a Superbill',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(onSuperbill);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, closed when its Visit was removed',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(closedByRemoval);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, paid and to withdraw before a Visit is removed',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(paidNoPayerToSend);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		},
		{
			name: 'The Claim draft screen, a Claim the clearinghouse did not take',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(notSent);
				throw new Error(`claim fixture: unmatched fetch path ${path}`);
			}
		}
	]
};
