// The care a solo Practice holds in seed:scenario's solo-practice,
// two-factor-owner and card-payments (#4663): four Clients months or weeks
// into their work and one just added, with Contracts signed, sent and not
// started, Invoices paid and open, and Visits behind and ahead. Help's
// public pictures come from it, so nothing in it reads as a test and nobody
// in it has had a loss.
//
// Everything but the bought Credits is written through the BFF. No endpoint writes in the past, so
// each record is then moved to the day it belongs to, with its Activity.
import type { APIRequestContext } from '@playwright/test';
import { backdateClients, backdateEngagementHistory, seedPurchasedCredits, type EngagementHistory, type ThenInPracticeZone } from '../e2e/stack';
import {
	addClient,
	contractFor,
	dayAfter,
	instantAfter,
	invitePortal,
	portalSessionFor,
	send,
	startAndSavePlan,
	type FoundedPractice,
	type NamedClient,
	type NamedEngagement
} from './seedThroughBff';

const RATE_CENTS = { birth: 180_000, postpartum: 96_000 } as const;

interface PaidInvoice {
	raisedDaysAgo: number;
	cents: number;
	paid: { daysAgo: number; method: 'check' | 'bank_transfer'; note: string };
}

interface OpenInvoice {
	raisedDaysAgo: number;
	dueInDays: number;
}

interface Care {
	client: NamedClient;
	startedDaysAgo: number;
	bornDaysAgo?: number;
	contract?: 'signed' | 'sent';
	paid?: PaidInvoice;
	// For what the Contract has left to bill.
	open?: OpenInvoice;
	// Days from today, the hour UTC, and how long a past one lasted.
	visits: readonly (readonly [days: number, hour: number, minutes?: number])[];
	birthPlan?: Record<string, string>;
}

const CARE: readonly Care[] = [
	{
		client: { givenName: 'Elena', familyName: 'Marchetti', kind: 'birth', dueInDays: 19, phone: '585-555-0142' },
		startedDaysAgo: 96,
		contract: 'signed',
		paid: { raisedDaysAgo: 90, cents: 90_000, paid: { daysAgo: 86, method: 'check', note: 'Check 1043' } },
		open: { raisedDaysAgo: 9, dueInDays: 12 },
		visits: [
			[-48, 15, 75],
			[-13, 18, 90],
			[4, 15]
		],
		birthPlan: {
			'Planned birth location': 'Hospital',
			'Preferences for atmosphere (music, lighting, etc.)': 'Lights low, the window open if we can, and my own playlist.',
			'Preferred pain relief': 'Open to options in the moment'
		}
	},
	{
		client: { givenName: 'Simone', familyName: 'Achterberg', kind: 'birth', dueInDays: 58, phone: '585-555-0117' },
		startedDaysAgo: 52,
		contract: 'signed',
		paid: { raisedDaysAgo: 45, cents: 60_000, paid: { daysAgo: 41, method: 'bank_transfer', note: 'Deposit' } },
		open: { raisedDaysAgo: 3, dueInDays: 27 },
		visits: [
			[-20, 16, 60],
			[9, 19]
		]
	},
	{
		client: { givenName: 'Miriam', familyName: 'Lindholm', kind: 'postpartum', phone: '585-555-0168' },
		startedDaysAgo: 34,
		bornDaysAgo: 29,
		contract: 'signed',
		paid: { raisedDaysAgo: 28, cents: RATE_CENTS.postpartum, paid: { daysAgo: 25, method: 'check', note: 'Check 377' } },
		visits: [
			[-22, 14, 180],
			[-8, 14, 150],
			[2, 14]
		]
	},
	{
		client: { givenName: 'Aisha', familyName: 'Rahman', kind: 'birth', dueInDays: 117, phone: '585-555-0193' },
		startedDaysAgo: 11,
		contract: 'sent',
		visits: [
			[-5, 20, 45],
			[16, 15]
		]
	},
	{
		client: { givenName: 'Leila', familyName: 'Novak', kind: 'birth', dueInDays: 149, phone: '585-555-0125' },
		startedDaysAgo: 0,
		visits: [[6, 17]]
	}
];

const at = (daysAgo: number, time: ThenInPracticeZone['time']): ThenInPracticeZone => ({ daysAgo, time });

function historyOf(engagementId: string, { startedDaysAgo: start, contract, paid, open, visits, birthPlan }: Care): EngagementHistory {
	const signedDaysAgo = start - 5;
	const logged = visits.map(([days]) => at(days < 0 ? Math.min(start - 2, 7 - days) : 2, '16:10'));
	const held = visits.filter(([days]) => days < 0);
	const invoices = [paid, open].filter((invoice) => invoice !== undefined);
	return {
		engagementId,
		startedAt: at(start, '10:05'),
		firstDoulaAttachedAt: at(start, '10:06'),
		portalInvitedAt: at(start - 1, '11:20'),
		contract: {
			createdAt: at(start - 2, '09:30'),
			sentAt: at(start - 2, '09:50'),
			signedAt: contract === 'signed' ? at(signedDaysAgo, '19:42') : undefined
		},
		activity: [
			{ action: 'engagement_created', nth: 1, at: at(start, '10:05') },
			{ action: 'doula_attached', nth: 1, at: at(start, '10:06') },
			{ action: 'birth_outcome_recorded', nth: 1, at: at(start - 6, '09:10') },
			{ action: 'portal_invite_sent', nth: 1, at: at(start - 1, '11:20') },
			{ action: 'portal_account_provisioned', nth: 1, at: at(start - 1, '20:15') },
			{ action: 'contract_created', nth: 1, at: at(start - 2, '09:30') },
			{ action: 'contract_priced', nth: 1, at: at(start - 2, '09:31') },
			{ action: 'contract_edited', nth: 1, at: at(start - 2, '09:44') },
			{ action: 'contract_sent', nth: 1, at: at(start - 2, '09:50') },
			{ action: 'contract_signed', nth: 1, at: at(signedDaysAgo, '19:42') },
			{ action: 'birth_plan_started', nth: 1, at: at(start - 40, '14:00') },
			{ action: 'birth_plan_edited', nth: 1, at: at(start - 40, '14:20') },
			...invoices.map(({ raisedDaysAgo }, index) => ({ action: 'invoice_raised', nth: index + 1, at: at(raisedDaysAgo, '09:15') })),
			...['payment_recorded', 'invoice_paid'].map((action) => ({ action, nth: 1, at: at(paid?.paid.daysAgo ?? 0, '12:00') })),
			{ action: 'care_phase_changed', nth: 1, at: at(start - 2, '16:10') },
			...logged.map((moment, index) => ({ action: 'visit_logged', nth: index + 1, at: moment })),
			...['visit_timing_recorded', 'visit_place_set'].flatMap((action) =>
				held.map(([days], index) => ({ action, nth: index + 1, at: at(-days, '18:30') }))
			)
		],
		messages: [],
		visits: logged.map((loggedAt) => ({ loggedAt })),
		plans: birthPlan ? { birth_plan: { startedAt: at(start - 40, '14:00'), changedAt: at(start - 40, '14:20') } } : {},
		invoices: [
			...(paid ? [{ raisedAt: at(paid.raisedDaysAgo, '09:15'), dueAt: at(paid.raisedDaysAgo - 14, '17:00'), paidAt: at(paid.paid.daysAgo, '12:00') }] : []),
			...(open ? [{ raisedAt: at(open.raisedDaysAgo, '09:15'), dueAt: at(-open.dueInDays, '17:00') }] : [])
		]
	};
}

async function addCare(request: APIRequestContext, practice: FoundedPractice, today: string, care: Care): Promise<NamedEngagement> {
	const { practiceId, owner, staffId } = practice;
	const engagement = await addClient(request, practice, today, care.client, { doulaStaffId: staffId });
	const parameters = { practiceId, engagementId: engagement.engagementId };
	if (care.bornDaysAgo !== undefined) {
		await send(request, 'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome', parameters, owner, {
			birthOutcome: 'live_birth',
			pregnancyEndedOn: dayAfter(today, -care.bornDaysAgo)
		});
	}
	if (care.contract === 'sent') await invitePortal(request, practice, engagement);
	if (care.contract !== undefined) {
		const portal = care.contract === 'signed' ? await portalSessionFor(request, practice, engagement) : undefined;
		await contractFor(request, practice, today, engagement, portal, { startsOn: dayAfter(today, -care.startedDaysAgo) });
	}
	if (care.birthPlan) await startAndSavePlan(request, practice, engagement, 'birth_plan', owner, care.birthPlan);
	for (const [days, hour, minutes] of care.visits) {
		const scheduledAt = instantAfter(today, days, hour);
		const { visitId } = await send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits', parameters, owner, { staffId, scheduledAt });
		if (minutes === undefined) continue;
		await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/timing', { ...parameters, visitId }, owner, {
			startedAt: scheduledAt,
			durationMinutes: minutes
		});
		await send(request, 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/place', { ...parameters, visitId }, owner, { place: 'home' });
	}
	return engagement;
}

/**
 * Fills a Practice signed up just now. `takeCards` runs once the paid
 * Invoices are settled by hand; the open ones are then raised for Clients to
 * pay by card.
 */
export async function fillSoloPractice(request: APIRequestContext, practice: FoundedPractice, today: string, takeCards?: () => Promise<void>): Promise<void> {
	const { practiceId, owner } = practice;
	seedPurchasedCredits(practiceId, CARE.length);
	for (const kind of ['birth', 'postpartum'] as const) {
		await send(request, 'PUT /api/practices/{practiceId}/rates/{kind}', { practiceId, kind }, owner, { amountCents: RATE_CENTS[kind] });
	}
	const book: (Care & NamedEngagement)[] = [];
	for (const care of CARE) {
		book.push({ ...care, ...(await addCare(request, practice, today, care)) });
	}

	const raise = (engagementId: string, billingMode: string, terms: { amountCents?: number; dueOn?: string }) =>
		send(request, 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices', { practiceId, engagementId }, owner, { billingMode, ...terms });
	for (const { engagementId, paid } of book) {
		if (!paid) continue;
		const { id: invoiceId } = await raise(engagementId, 'by_hand', { amountCents: paid.cents });
		const { daysAgo, method, note } = paid.paid;
		await send(request, 'POST /api/practices/{practiceId}/invoices/{invoiceId}/payments', { practiceId, invoiceId }, owner, {
			method,
			note,
			paidOn: dayAfter(today, -daysAgo)
		});
	}
	await takeCards?.();
	for (const { engagementId, open } of book) {
		if (open) await raise(engagementId, takeCards ? 'stripe' : 'by_hand', { dueOn: dayAfter(today, open.dueInDays) });
	}

	for (const care of book) {
		if (care.contract !== undefined) backdateEngagementHistory(historyOf(care.engagementId, care));
	}
	backdateClients(
		book
			.filter(({ startedDaysAgo }) => startedDaysAgo > 0)
			.map(({ clientId, startedDaysAgo }) => ({ clientId, addedAt: at(startedDaysAgo, '09:40'), activity: [at(startedDaysAgo, '09:40')] }))
	);
}
