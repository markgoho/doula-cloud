/*
 * The lines are hostile on purpose: a long doula name, a long Client name,
 * and a payer name too wide for a narrow screen.
 */
import { jsonResponse } from '#lib/testResponse.js';
import { practiceSession, type RouteFixture } from '../../../../../../routeFixture.js';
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
		{ kind: 'minimum-minutes', min: 30 }
	],
	timelyBy: '2027-06-08',
	daysLeft: 80,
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
		line(2, { serviceId: 'birth', procedureCode: 'T1033', placeOfService: '21', rateCents: 67_500, expectedCents: 67_500, chargeCents: undefined, minutes: undefined }),
		line(3, { expectedCents: undefined, rateCents: undefined, daysLeft: undefined, timelyBy: undefined })
	],
	problems: [
		{ code: 'enrollment_not_live', text: 'Your Practice has no live claims enrollment with New York Medicaid yet', overridable: false },
		{ code: 'no_charge', text: 'Your Practice has no charge for T1033. An Owner or Admin sets it in Settings, Claim charges', overridable: false },
		{ code: 'birth_attestation_missing', text: `${longDoula} has not attested that a licensed practitioner attended the birth`, lineId: 'line-2', overridable: false }
	],
	warnings: ['A visit that is not kept is not reimbursed.'],
	enrollmentPending: true,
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
		action: { code: 'correct', text: 'Correct the Claim and send it again' },
		deadline: { label: 'Correct by', date: '2027-05-17' },
		correctionsLeft: 2,
		paidCents: 5000,
		expectedCents: 8437
	}
};

export const correctionDraft: ClaimDraft = {
	...readyDraft,
	version: 2,
	frequencyCode: '7',
	correction: { ofVersion: 1, namedField: 'units', namedBecause: 'The payer counts this service as part of another service it already paid.' },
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

export const voidable: ClaimDraft = { ...paidInPart, claimStatus: { ...paidInPart.claimStatus, canVoid: true } };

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
		action: { code: 'refile', text: 'Fix what is wrong, then file it again' },
		deadline: { label: 'Send by', date: '2027-06-08' },
		expectedCents: 8437
	}
};

export const sendFailed: ClaimDraft = {
	...notSent,
	submission: { status: 'failed', requestedAt: '2027-03-20T16:00:00Z', canSendAgain: true }
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Claim draft screen',
	component: Page,
	params: { practiceId: 'practice-1', engagementId: 'engagement-1', claimId: 'claim-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1/claims/claim-1',
	pageData: practiceSession(['owner']),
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
			name: 'The Claim draft screen, paid nothing and no decision given',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(noDecision);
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
			name: 'The Claim draft screen, with no live remittance enrollment',
			respond: (path) => {
				if (path.endsWith('/claims/claim-1')) return jsonResponse(withoutRemittance);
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
