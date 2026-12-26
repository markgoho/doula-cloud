/*
 * The Staff-side Engagement detail hub, as the continuum check sees it
 * (#595).
 *
 * `onMount` cascades through detail, Visits, Messages, both Plan
 * sections, the Contract, Invoices and (Owner/Admin only) Offers, in
 * that order (see the route's own `onMount`) -- `respond` answers every
 * one of them so the cascade completes rather than stalling partway
 * through. `detail.clientName` is the title, gated on load exactly like
 * the existing approval-screen fixture, and carries #537's hyphenated
 * double-barreled name; the Contract's merge-field values and a Visit's
 * `staffName` carry it again, since both are exactly the free-text shape
 * `DataTable`/`ContractView` were already fixed against.
 *
 * Two sessions (#928). This route reads four predicates -- `isOwner`,
 * `isOwnerOrAdmin`, `isDoula` and `isAmbientContractor` -- and hands
 * three of them down to `ContractStatus`, `InvoiceSection` and
 * `BirthOutcomeSection` as props, so the branching continues below the
 * route and the subset question has to be asked there too.
 *
 * Nearly all of it is additive, and the two reads a narrower session is
 * refused -- the roster and Offers -- answer `undefined` rather than
 * throwing, so their sections are left out silently instead of drawing a
 * refusal; the Contract and the Invoices are `staffauth.AnyStaff`, so no
 * session meets an error Notice here either. One branch is not additive,
 * and it is the reason this route has a second declared session: #971's
 * `onRequestVoid` is wired the other way round -- `isOwnerOrAdmin ?
 * undefined : handleRequestVoidContract` -- so a Doula who is neither
 * Owner nor Admin reads a whole affordance the base cannot draw. See
 * `asDoula` below.
 *
 * Everything else is the base with things taken away. An Admin loses the
 * InvoiceSection's Owner link and her own Visit default. A contractor
 * Doula loses the Contract's PDF download and the birth-outcome control,
 * and since #2002 reads one information line in place of the Invoice
 * list, which no other session draws, so she is `asContractor` below.
 */
import type { EngagementDetail } from '#lib/bff.generated.js';
import type { Contract } from '#lib/contract.js';
import type { DoulaFee } from '#lib/doulaFee.js';
import type { ContractorInvoice, Invoice } from '#lib/invoice.js';
import type { EngagementHours } from '#lib/hours.js';
import { jsonResponse } from '#lib/testResponse.js';
import type { EngagementOnCall } from '#lib/onCall.js';
import { billsMedicaid, bindPage, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import { nth, TYPICAL_CLIENTS, TYPICAL_DOULAS, TYPICAL_STAFF } from '../../../../typicalAgency.js';
import { activityPage as clientActivity, detail as clientDetail, notesPage } from '../../clients/[clientId]/clientRecord.fixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './EngagementScreen.svelte';

const clientName = 'Anne-Marie Ochieng-Whitfield';

/*
 * Her record (#1610), read only to word the link to her details journey.
 * The Client detail hub's own record, renamed to the Client this
 * Engagement is for and with no phone number on file, so the link reads
 * "Add", the longer of its two wordings.
 */
const clientRecord = {
	...clientDetail,
	id: 'client-1',
	givenName: 'Anne-Marie',
	familyName: 'Ochieng-Whitfield',
	phone: ''
};

/*
 * A 14-doula agency's roster -- fourteen Doulas, plus a
 * bookkeeper who holds no Doula role and so never belongs in a Visit
 * picker. The names are long and double-barreled on purpose: the two
 * Visit pickers (#268) are `<select>`s inside a `DataTable` row-actions
 * cell, and the continuum sweep renders this fixture from 320px up
 * (ADR-0024, ADR-0025), so the widest realistic name is what the check
 * has to survive.
 */
const doulaNames = [
	'Anne-Marie Ochieng-Whitfield',
	'Jordan Reyes',
	'Priyanka Venkataraman-Solberg',
	'Guadalupe Fernández-Castellanos',
	'Nkechi Adaeze Onyekwere-Balogun',
	'Siobhán Ní Mhurchadha-Kavanagh',
	'Maria Aparecida do Nascimento',
	'Tuiasosopo Faamausili-Leota',
	'Beatrix Vandenberghe-Koopmans',
	'Aleksandra Wiśniewska-Rutkowski',
	'Chidinma Oluwaseun Adeyemi-Cole',
	'Rosalind Featherstonehaugh-Payne',
	'Xiomara Delgado-Villanueva',
	'Kanyakumari Balasubramanian'
];

const roster = [
	...doulaNames.map((name, index) => ({
		staffId: `staff-${index + 1}`,
		name,
		email: `doula-${index + 1}@example.test`,
		roles: index === 0 ? ['owner', 'doula'] : ['doula'],
		employmentType: index % 3 === 0 ? 'contractor' : 'employee',
		workState: 'NY',
		workStateReportedAt: '2026-01-01T00:00:00Z'
	})),
	{
		staffId: 'staff-bookkeeper',
		name: 'Winifred Abernathy-Castellano',
		email: 'books@example.test',
		roles: ['admin'],
		employmentType: 'employee',
		workState: 'NY',
		workStateReportedAt: '2026-01-01T00:00:00Z'
	}
];

/*
 * Who may be named on a Visit at *this* Engagement (#911) -- what the two
 * Visit pickers are drawn from now, rather than the Practice-wide roster
 * above. Every third roster member is a contractor, and none of them is
 * attached here, so the picker has to carry the widest realistic name
 * *plus* its marker at 320px (ADR-0024, ADR-0025). `staff-10`, one of the
 * longest names, was on this work until last year, which is the longest
 * marker: "(work ended Dec 22, 2025)" (#4524). `staff-1` is the caller -- an Owner who is also a Doula, and
 * a contractor -- and she is nameable regardless, because naming yourself
 * takes the self rule and never the attachment one.
 */
export const visitAssignees = roster
	.filter((member) => member.roles.includes('doula'))
	.map(({ staffId, name, employmentType }) => {
		const canBeNamed = staffId === 'staff-1' || employmentType === 'employee';
		return {
			staffId,
			name,
			employmentType,
			nameable: canBeNamed,
			...(!canBeNamed && staffId !== 'staff-10' && { reason: 'contractor_without_accepted_offer' }),
			...(staffId === 'staff-10' && { reason: 'contractor_work_ended', endedOn: '2025-12-22' })
		};
	});

/*
 * #1093's on-call panel for this birth: a window, a primary on call for
 * all of it, a backup narrowed to the last fortnight, and two gaps --
 * one nobody is covering and one somebody is. The two gap states are
 * both here because the section renders them differently, which is the
 * fixture rule #720 states.
 */
export const onCallPanel: EngagementOnCall = {
	window: { start: '2026-10-09', end: '2026-11-13' },
	rule: {
		startRule: 'gestational_week',
		startWeek: 37,
		graceDays: 14,
		overridden: false,
		practice: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 }
	},
	doulas: [
		{
			staffId: 'staff-1',
			name: 'Persephone Vandermeulen-Achterberg, CD(DONA)',
			stretches: [],
			onCall: [{ start: '2026-10-09', end: '2026-11-13' }],
			otherBirthsTonight: 0,
			phone: '+15855550142'
		},
		{
			staffId: 'staff-2',
			name: 'Bo Ng',
			stretches: [{ from: '2026-10-31' }],
			onCall: [{ start: '2026-10-31', end: '2026-11-13' }],
			otherBirthsTonight: 0
		}
	],
	gaps: [
		{
			id: 'gap-1',
			engagementId: 'engagement-1',
			staffId: 'staff-1',
			staffName: 'Persephone Vandermeulen-Achterberg, CD(DONA)',
			startsAt: '2026-10-17T22:00:00Z',
			endsAt: '2026-10-18T10:00:00Z',
			reason:
				'At a wedding four hours away with no reliable signal, and back the following morning'
		},
		{
			id: 'gap-2',
			engagementId: 'engagement-1',
			staffId: 'staff-2',
			staffName: 'Bo Ng',
			startsAt: '2026-11-01T02:00:00Z',
			endsAt: '2026-11-01T14:00:00Z',
			coveringStaffId: 'staff-1',
			coveringStaffName: 'Persephone Vandermeulen-Achterberg, CD(DONA)'
		}
	]
};

export const detail: EngagementDetail = {
	engagementId: 'engagement-1',
	clientId: 'client-1',
	clientEmailSuppressed: false,
	clientHasEmail: true,
	clientHasPhone: false,
	clientStanding: 'live',
	clientsCanPay: true,
	// #2004: the conversation name the page's sentences use, and the
	// title, her record's own: she has no preferred name, so given and
	// family names together.
	clientName: clientRecord.givenName,
	clientDisplayName: clientName,
	status: 'active',
	createdAt: '2026-08-01T00:00:00Z',
	// #874: what the Practice sold. 'birth' agrees with the recorded birth
	// outcome below -- a postpartum Engagement never carries one -- and is
	// what earns the Kind section's "Change to Postpartum" control its own
	// row in the sweep.
	kind: 'birth',
	dueDate: '2027-03-01',
	// #253: the one legal move from 'active' every role in the fixture's
	// own role table reaches, so the continuum check sees the status
	// section's "End care" control rendered, not hidden.
	statusMoves: ['completed'],
	// #943: a recorded pair, so the sweep sees the Birth outcome section's
	// read-back and both of an Owner's controls beside it rather than only
	// its "nothing recorded yet" line. Recorded on an `active` Engagement
	// on purpose -- ADR-0015 forbids auto-completion on a recorded
	// outcome, because postpartum and bereavement care continue after it.
	// The contractor Doula branch is not a variant here: her tree is a
	// strict subset of this one (the same read-back, no controls), so it
	// realizes nothing this fixture has not already measured, and
	// BirthOutcomeSection's own style-guide page sweeps it directly.
	birthOutcome: 'live_birth',
	pregnancyEndedOn: '2026-08-14',
	birthOutcomeRecordedBy: 'Priya Raman',
	birthOutcomeRecordedAt: '2026-08-15T14:00:00Z',
	// #2277, #2317: the BFF's answers for a live birth -- the Client still
	// reads her Birth Plan, and no new one is started.
	offersBirthPlanToStart: false,
	offersBirthPlan: true,
	// #2492: the base's Owner reads the Doula fees below, so the BFF says
	// so up front and the section stands from the first frame.
	hasDoulaFees: true,
	// #2591: the BFF says which records exist. The base has a Contract and
	// a Birth Plan and no Care Plan, as its `respond` answers.
	hasCarePlan: false,
	hasBirthPlan: true,
	hasContract: true,
	// #2755: Visits, Messages, Invoices and Offers all exist, as the base's
	// `respond` answers them, so the order is the busiest one.
	hasVisits: true,
	hasMessages: true,
	hasInvoices: true,
	hasOffers: true,
	hasHours: true,
	careWeeks: 12,
	// #2597: the Note typed on the Request that started this Engagement,
	// long and in two lines, as the Owner (its reader) would have written it.
	startNote: {
		text: 'Heard about us from her midwife, who asked that we keep the first visit short.\nPrefers text messages to calls before 9am and after 8pm.',
		writtenBy: 'Persephone Ochieng-Whitfield',
		writtenAt: '2026-08-01T14:30:00Z'
	},
	// #1598: who is on this work. Two Doulas, the on-call panel's
	// own primary and backup, so the summary's row holds its busiest
	// state: the plural label and two names on one line, the first of
	// them the longest name on this screen. The reader is one of them
	// (`staff-1`), so the BFF answers `canAttachSelf: false`: she is on
	// it already. That is the only reason. She is an Owner who is a
	// contractor Doula, and the BFF offers that reader the control on an
	// Engagement she is not on (#1625). The empty state and the control
	// are `asDoula`'s, below.
	doulas: [
		{ staffId: 'staff-1', name: 'Persephone Vandermeulen-Achterberg, CD(DONA)', openVisits: 0 },
		{ staffId: 'staff-2', name: 'Bo Ng', openVisits: 0 }
	],
	canAttachSelf: false,
	canAddDoulas: true,
	// #4243: the one other person the Client shares this care with.
	supportPerson: { name: 'Bartholomew Featherstonehaugh-Castellanos', state: 'accepted', seesMessages: true },
	// #2003: the reader's own agreed fee. She is an Owner who is a
	// contractor Doula on this Engagement, the person ADR-0008's amendment
	// on #1625 still offers work with a fee, so the Contract section's
	// "Your fee" row is drawn on the base. A four-figure fee, the widest
	// the row gets.
	yourFee: {
		amountCents: 1_262_000,
		acceptedOn: '2026-07-22',
		// #2269: the terms she accepted, the Practice's own words, a pasted
		// URL the value column must break.
		terms: 'Primary doula for the birth, on call from 38 weeks: https://www.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake'
	}
};

/*
 * The Contract this Engagement carries (#885). Until this existed the
 * route's `respond` answered `/contract` with a 404, so the Contract
 * section rendered nothing but its "Make a Contract" button and
 * the sweep never saw the section's own controls at any width -- not
 * #302's signed-PDF download, and not the Void button that predates it.
 *
 * An Engagement holds one Contract, so "a row set realizing every state
 * a field renders differently" (ADR-0025's Fixtures section) resolves
 * here to one Contract carrying every render-distinct state at once
 * rather than to several rows. `signed` is the status that earns them:
 * ContractStatus offers Download and Void only on a signed Contract, and
 * `voided` renders a strict subset of it (a terminal notice and nothing
 * to click). `amountChangedAt` and `voidRequests` are the section's other
 * two presence-branched fields, both absent from the component's own
 * style-guide demos, so this is the only place either is swept: one open
 * request draws an Owner's Decline control beside who asked and why, and
 * one declined request draws the answer the asker reads afterwards.
 *
 * The `draft` branch is not declared here: it is a different Contract,
 * not a different session, and the route spec reaches it by spreading
 * this one. The Doula branch -- who is offered "Request void" rather than
 * Void -- is a session, and is now declared as `asDoula` below
 * ([#928](https://github.com/markgoho/doula-cloud/issues/928)). This
 * Contract's `signed` status is what makes that branch reachable at all:
 * `ContractStatus` gates the whole request-void affordance on
 * `status === 'signed' && onRequestVoid`.
 *
 * The values are hostile per #537: the Client's own double-barreled name
 * again, the Practice's full name, a four-figure price, a scope that runs
 * to a real paragraph, and a URL inside a void request's reason -- the
 * one shape that made the baseline sweep on #521 go red at all.
 */
export const contract: Contract = {
	engagementId: 'engagement-1',
	status: 'signed',
	hasSignedPdf: true,
	canRemind: false,
	prose:
		'This agreement is between {{practice_name}} and {{client_name}}, for {{scope_of_service}}, beginning {{engagement_start_date}} and ending {{engagement_end_date}}, for a fee of {{price}}. Cancellation, refund and on-call terms are published at https://riverside-doula-collective.example.test/policies/client-agreement and are incorporated here by reference.',
	mergeFields: [
		'practice_name',
		'client_name',
		'scope_of_service',
		'engagement_start_date',
		'engagement_end_date',
		'price'
	],
	values: {
		practice_name: 'Riverside Doula Collective',
		client_name: clientName,
		scope_of_service:
			'Two prenatal visits, continuous labor support from active labor through the first hour after birth, one postpartum visit in the home, and unlimited phone and message support from 37 weeks until two weeks after the birth.',
		// #2222: a date field holds the day its date control sends, and the
		// prose prints it as "Jan 12, 2027".
		engagement_start_date: '2027-01-12',
		engagement_end_date: '2027-03-29',
		price: '$4,500.00'
	},
	amountCents: 450_000,
	postpartumHours: { minutes: 750, included: true },
	terms: [{ label: 'Postpartum hours included', value: '12.5 hours' }],
	// #968: the price moved after this Contract was created, so the
	// section's "Price changed on" line renders rather than staying absent.
	amountChangedAt: '2026-08-19T00:00:00Z',
	// #2104: how it came to be -- sent by a Staff member and signed under
	// a typed legal name, both as long as a real one runs.
	sent: { at: '2026-08-12T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' },
	signed: { at: '2026-08-14T20:12:00Z', by: clientName },
	// #2958: a voided Contract this one replaced, kept as history with the
	// longest names and the longest reason the section has to hold.
	id: 'contract-2',
	earlier: [
		{
			id: 'contract-1',
			voidedAt: '2026-07-02T15:00:00Z',
			voidedByErasure: false,
			voidedBy: 'Anne-Marie Ochieng-Whitfield',
			requestedBy: 'Priyanka Venkataraman-Solberg',
			reason: 'Signed the postpartum template for a birth Client; the scope and the fee were both wrong.'
		}
	],
	// #971: one request still waiting on an Owner's decision, and one
	// already declined -- the two states ContractStatus renders
	// differently. A granted request needs no row: `status` reads 'voided'
	// by the time one exists, which is a different Contract than this.
	voidRequests: [
		{
			id: 'void-request-1',
			requestedBy: 'staff-3',
			requestedByName: 'Priyanka Venkataraman-Solberg',
			reason:
				'The Client moved her care to a hospital outside our service area and asked to end the agreement; her message is at https://example.test/practices/practice-1/engagements/engagement-1/messages/message-1.',
			status: 'open',
			createdAt: '2026-08-20T00:00:00Z'
		},
		{
			id: 'void-request-2',
			requestedBy: 'staff-4',
			requestedByName: 'Guadalupe Fernández-Castellanos',
			reason: 'Asked to void after the due date moved by three weeks.',
			status: 'declined',
			declineReason:
				'A moved due date does not end the agreement — the dates on it are indicative, and the scope of service has not changed.',
			decidedBy: 'staff-1',
			decidedAt: '2026-08-21T00:00:00Z',
			createdAt: '2026-08-18T00:00:00Z'
		}
	]
};

/*
 * The Membership `practices/[practiceId]/+layout.ts` merges in -- an Owner
 * who is also a Doula, the role that sees every control this route draws.
 * Exported so the route's own spec mounts the same reader the sweep does
 * rather than describing a second one beside it (#885).
 */
/*
 * The Birth Plan a Client at 37 weeks has written (#3029): four parts, fifteen
 * questions, thirteen answered, the pain-relief answer the seventh question. A
 * plan of three answers fits any cap, so the record's pane is checked on this.
 */
const longBirthPlanFields = [
	['h1', 'section_header', 'Labor and birth'],
	['place', 'short_text', 'Where you plan to give birth'],
	['support', 'long_text', 'Who will be with you'],
	['atmosphere', 'long_text', 'Preferences for atmosphere (music, lighting, etc.)'],
	['movement', 'long_text', 'Moving and positions in labor'],
	['h2', 'section_header', 'Comfort and pain relief'],
	['comfort', 'long_text', 'What helps you when you are in pain'],
	['medication', 'single_select', 'Pain medication'],
	['avoid', 'long_text', 'Anything you want to avoid'],
	['h3', 'section_header', 'If plans change'],
	['cesarean', 'long_text', 'If a cesarean is needed'],
	['transfer', 'long_text', 'If you are moved to another hospital'],
	['decisions', 'short_text', 'Who speaks for you if you cannot'],
	['h4', 'section_header', 'After the birth'],
	['skin', 'single_select', 'Skin to skin'],
	['cord', 'short_text', 'Cord clamping'],
	['feeding', 'single_select', 'Feeding plan'],
	['visitors', 'long_text', 'Visitors'],
	['other', 'long_text', 'Anything else your Doula should know']
].map(([id, type, label], order) => ({
	id: `bp-${id}`,
	type,
	label,
	order,
	...(type === 'single_select' && { options: ['Yes', 'No', 'Not sure yet'] })
}));

const longBirthPlanAnswers = {
	'bp-place': 'Highland Hospital, Family Maternity Center',
	'bp-support': 'My partner Devon the whole time. My mother Lorraine in the waiting room until the baby is here, then with us.',
	'bp-atmosphere': 'Low lights and the playlist Devon made. As few people in the room as the staff can manage. Please ask before students come in.',
	'bp-movement': 'I want to walk and use the tub for as long as I can. I do not want to be on my back to push unless there is a reason.',
	'bp-comfort': 'Counter pressure on my lower back, a cold cloth, and someone counting with me. I go quiet when it gets hard; that does not mean stop.',
	'bp-medication': 'Not sure yet',
	'bp-avoid': 'Please do not offer the epidural. I will ask if I want it. No Pitocin without talking it through with Devon and me first.',
	'bp-cesarean': 'Devon stays with me. Clear drape if they have one. Baby to my chest in the operating room if we are both well.',
	'bp-decisions': 'Devon Boyd, (585) 555-0188',
	'bp-skin': 'Yes',
	'bp-cord': 'Wait until it stops pulsing',
	'bp-feeding': 'Yes',
	'bp-visitors': 'Nobody but Devon and my mother for the first day.'
};

/*
 * A Birth Plan the Client has not read (#2004): its Client row says so.
 */
/*
 * #4283: hours sold daytime and overnight, one over; a Visit with a planned end
 * and one with none, each with no length; and Visits that used hours, one with
 * no date.
 */
export const hours: EngagementHours = {
	balances: [
		{ kind: 'daytime', boughtMinutes: 1200, usedMinutes: 630, leftMinutes: 570, overMinutes: 0 },
		{ kind: 'overnight', boughtMinutes: 1440, usedMinutes: 1560, leftMinutes: 0, overMinutes: 120 }
	],
	tellsOvernight: true,
	included: false,
	ended: false,
	doulas: [
		{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', minutes: 2150 },
		{ staffId: 'staff-2', name: 'Bo Ng', minutes: 40 }
	],
	visits: [
		{ visitId: 'visit-8', staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', at: '2027-03-19T02:00:00Z', minutes: 1560, kind: 'overnight' },
		{ visitId: 'visit-7', staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', at: '2027-03-12T15:00:00Z', minutes: 590, kind: 'daytime' },
		{ visitId: 'visit-6', staffId: 'staff-2', name: 'Bo Ng', minutes: 40, kind: 'daytime' }
	],
	missing: [
		{ visitId: 'visit-5', staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', at: '2027-03-10T03:00:00Z', plannedEnd: '2027-03-10T11:00:00Z' },
		{ visitId: 'visit-4', staffId: 'staff-2', name: 'Bo Ng', at: '2027-03-09T15:00:00Z' }
	]
};

export const hoursAtCareEnd: EngagementHours = {
	...hours,
	balances: [
		{ kind: 'daytime', boughtMinutes: 1800, usedMinutes: 1530, leftMinutes: 270, overMinutes: 0 },
		{ kind: 'overnight', boughtMinutes: 1440, usedMinutes: 1440, leftMinutes: 0, overMinutes: 0 }
	],
	ended: true,
	missing: [],
	money: { worthCents: 20_250, paidCents: 267_000, refundedCents: 0 }
};

export const birthPlan = {
	engagementId: 'engagement-1',
	planType: 'birth_plan',
	fields: longBirthPlanFields,
	answers: longBirthPlanAnswers,
	// #2133: its start, which the last save's row replaces on screen.
	started: { at: '2026-08-20T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' },
	// #2104: its last save, by the longest name the roster holds.
	lastEdited: { at: '2026-08-26T15:00:00Z', by: 'Priyanka Venkataraman-Solberg' }
};

/*
 * A Care Plan a Doula would keep (#3032): nine questions in four parts, seven
 * answered in twenty to forty-five words each, so the briefing is swept at
 * the length it is read at.
 */
const carePlan = {
	...birthPlan,
	planType: 'care_plan',
	fields: [
		['cp-h1', 'section_header', 'Before this pregnancy'],
		['cp-births', 'long_text', 'Earlier births and how they went'],
		['cp-health', 'long_text', 'Health and this pregnancy'],
		['cp-h2', 'section_header', 'At home'],
		['cp-people', 'long_text', 'Who is at home and who helps'],
		['cp-house', 'long_text', 'Getting in: parking, door, pets'],
		['cp-h3', 'section_header', 'What to watch for'],
		['cp-worries', 'long_text', 'Worries and what sets them off'],
		['cp-team', 'long_text', 'The care team and how it has gone'],
		['cp-h4', 'section_header', 'After the birth'],
		['cp-feeding', 'long_text', 'Feeding last time'],
		['cp-mood', 'long_text', 'Mood after the last birth'],
		['cp-help', 'short_text', 'Help lined up for the first two weeks']
	].map(([id, type, label], order) => ({ id, type, label, order })),
	answers: {
		'cp-births':
			'One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidural at hour 20 that she did not want and felt talked into. Healthy baby. She calls it "the birth that happened to me".',
		'cp-health':
			'Uncomplicated. Mild anemia, on iron since week 28. Swelling in the feet from week 35; blood pressure normal at every check.',
		'cp-people':
			'Her partner works days at the university and can leave at any time. A son, 3. Her mother is 20 minutes away and takes him when labor starts.',
		'cp-house':
			'Second floor, side door on the side street. Park on the street, not the shared driveway. One dog, friendly and loud; her partner puts him in the back room.',
		'cp-worries':
			'Being rushed, and being offered medication more than once. She goes quiet when she is overwhelmed; her partner reads it as fine. Ask her directly.',
		'cp-team':
			'Midwife group at Highland, has seen four of the six. Likes one of them best. Did not feel heard by the on-call OB at her 36-week visit.',
		'cp-feeding':
			'Breastfed for five months with a rough first three weeks; wants a lactation visit booked before discharge this time.'
	},
	lastEdited: { at: '2026-08-26T15:00:00Z', by: 'Priyanka Venkataraman-Solberg' },
	started: { at: '2026-08-21T15:00:00Z', by: 'Priyanka Venkataraman-Solberg' }
};

export const session = {
	practiceId: 'practice-1',
	// #909: which roster entry the reader herself is. The type has always
	// required it and the fixture's inline object had always omitted it,
	// which `props`'s own `Record<string, unknown>` could not catch --
	// naming the export is what surfaced it. `staff-1` is the roster's
	// Owner-Doula, so the Visit picker opens on her the way it does for a
	// real reader who is on the roster.
	staffId: 'staff-1',
	practiceName: 'Riverside Doula Collective',
	roles: ['owner', 'doula'],
	// The roster above already says `staff-1` is a contractor, and
	// `visitAssignees` leans on it for the self rule, so naming the
	// `staffId` made the old `false` a contradiction rather than an
	// omission. It changes nothing the screen draws: `isAmbientContractor`
	// is `isContractor && !isOwnerOrAdmin`, so an Owner who contracts is
	// never the ambient contractor ADR-0008 confines. The rule for who is
	// attached without an Offer confines that same contractor and no
	// other (#1625), so this reader may put herself on an Engagement.
	isContractor: true,
	timezone: 'America/New_York',
	onCallChangesAt: '08:00',
	flags: billsMedicaid.flags
};

/*
 * The Doula's own reading of this Engagement (#928), and the one session
 * besides the base with something of its own on screen.
 *
 * #971 wires `onRequestVoid` the opposite way from every other role prop
 * on this page -- `isOwnerOrAdmin ? undefined : handleRequestVoidContract`
 * -- because asking for a signed Contract to be voided is the errand of
 * somebody who cannot void it herself. So `ContractStatus` opens a whole
 * region to her that the base fixture's Owner-Doula cannot reach, and
 * until now it was swept never.
 *
 * Which of that region's three states she lands in is the inherited
 * Contract's doing, and the widest of them is the one she gets: the
 * Contract above already carries an open void request, so she reads
 * "Void requested -- waiting for an owner or admin to decide." where the
 * Owner reads her Decline control. The other two are a single secondary
 * Button, and the reason form behind it, which needs a click the sweep
 * never makes.
 *
 * An employee Doula rather than a contractor one: the contractor's own
 * screen is `asContractor`, below.
 *
 * `props`, not `pageData`: this route reads `data.session`, handed to it
 * by its own `+page.ts` (#695), and `props` is restated whole -- so the
 * Engagement itself is spread back in beside the changed session.
 * `respond` is inherited deliberately. It answers the roster and the
 * Offers a real Doula would be refused, which leaves her holding two
 * sections she would not really have; that costs nothing, because both
 * are already measured on the base, and the alternative is a second
 * `respond` restating twelve answers to remove content rather than add
 * it. The fixture is already deliberately not role-consistent for the
 * same reason its Clients-list sibling is: what the sweep asks is how
 * much room the widest line needs.
 */
export const asDoula: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, as a Doula',
	// #1598: the other state of the summary's Doula row, and the control
	// that goes with it -- nobody is on the Engagement, so the row reads
	// "No Doula" and an employee Doula is offered "Put me on this
	// Engagement". It rides this variant because the base has its Doulas
	// on it, the reader among them, and the sweep needs the empty row.
	// The base's Owner, a contractor Doula, is offered the control too on
	// an Engagement she is not on (#1625).
	component: bindPage(Page, {
		data: {
			...detail,
			doulas: [],
			canAttachSelf: true,
			canAddDoulas: true,
			// #2522: the longest Client sign-in row the summary draws, the
			// refused status with its way on, rides here too; the base's
			// reads "Never invited".
			clientPortalInviteStatus: 'refused',
			// #2492: answered for an Owner or Admin only.
			hasDoulaFees: false,
			session: { ...session, roles: ['doula'], isContractor: false }
		}
	})
};

/*
 * #4358: another Doula's "I can't do this one", with every act an Owner has on
 * it and a reason as long as a person types on a phone.
 */
export const cantDoRequest = {
	id: 'cant-do-1',
	engagementId: 'engagement-1',
	clientName: 'Anne-Marie Ochieng-Whitfield',
	staffId: 'staff-9',
	name: 'Marguerite Oyelaran-Vasquez',
	reason: 'My own surgery is booked for the week of the due date, and I will not be driving for a while after it.',
	createdAt: '2026-12-23T22:20:00Z',
	openVisits: 2,
	isYours: false,
	canKeepOn: true
};

/*
 * The contractor Doula's own reading (#2002, #2094). She is not a strict
 * subset of `asDoula`: her Invoices section is a table of dates and
 * status with no money, and an information line, which no other session
 * draws. `props` for the same reason `asDoula` gives. Its own `respond`
 * for the one path whose answer is hers alone, the rest the base's: one
 * row of each state her rows draw differently -- an Invoice counted late
 * (Overdue, with no Paid day), one paid (a Paid day), and one void.
 */
export const contractorInvoices: ContractorInvoice[] = [
	{ id: 'invoice-late', status: 'open', raisedOn: '2026-08-01', dueOn: '2026-08-31', daysOverdue: 12, paymentProcessing: false },
	{
		id: 'invoice-paid',
		status: 'paid',
		raisedOn: '2026-07-01',
		dueOn: '2026-07-31',
		paidOn: '2026-07-20',
		daysOverdue: 0,
		paymentProcessing: false
	},
	{ id: 'invoice-void', status: 'void', raisedOn: '2026-06-01', dueOn: '2026-07-01', daysOverdue: 0, paymentProcessing: false }
];

/*
 * #2271: the Doula fees section, one row of each state it draws -- a
 * contractor still on the birth and not paid, and one whose Attachment
 * ended, paid another way with the longest note a Practice would write.
 */
export const doulaFees: DoulaFee[] = [
	{
		attachmentId: 'attachment-1',
		staffId: 'staff-1',
		doulaName: 'Anne-Marie Ochieng-Whitfield',
		amountCents: 450_000,
		acceptedOn: '2026-07-02'
	},
	{
		attachmentId: 'attachment-2',
		staffId: 'staff-2',
		doulaName: 'Persephone Ochieng-Whitfield',
		amountCents: 125_000,
		acceptedOn: '2026-05-02',
		endedOn: '2026-08-14',
		paid: {
			id: 'fee-payment-1',
			amountCents: 125_000,
			method: 'other',
			note: 'Zelle to the business account, reference DC-2026-0814-backup-doula',
			paidOn: '2026-08-30',
			recordedBy: 'Anne-Marie Ochieng-Whitfield',
			recordedAt: '2026-08-30T15:00:00Z'
		}
	}
];

export const asContractor: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, as a contractor Doula',
	component: bindPage(Page, {
		data: {
			...detail,
			hasDoulaFees: false,
			session: { ...session, roles: ['doula'], isContractor: true }
		}
	}),
	respond: (path) => {
		if (path.endsWith('/contract/invoices')) return jsonResponse({ items: contractorInvoices, hasMore: false, hasUnbilled: true });
		// #4358: on the work, so the act is offered.
		if (path.endsWith('/cant-do')) return jsonResponse({ canAsk: true, requests: [] });
		return fixture.respond!(path);
	}
};

/*
 * #1885: the Contract section's other tree -- no Contract yet, and no rate
 * for this Engagement's kind, so "Make a Contract" is withheld with
 * the reason and, for the base's Owner, the link to the Rates page. Its
 * own `respond`, because the branch is two answers the base gives
 * differently: `/contract` is a 404 and `/rates` holds no amount. Every
 * other path is the base's answer.
 */
export const withNoRate: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with no Contract and no rate for its kind',
	component: bindPage(Page, { data: { ...detail, hasContract: false, session } }),
	respond: (path) => {
		if (path.endsWith('/contract')) return jsonResponse('not found', 404);
		if (path.endsWith('/rates')) {
			return jsonResponse({
				rates: [
					{ kind: 'birth' },
					{ kind: 'postpartum' }
				],
				postpartumHours: {}
			});
		}
		return fixture.respond!(path);
	}
};

/*
 * #3033: the Contract pane while it waits for a signature: the Sent step
 * with the latest send, the first one and whether it was opened, and "Send
 * it again" offered. Every other read is the base's answer.
 */
export const withASentContract: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with a Contract sent and waiting for a signature',
	component: bindPage(Page, { data: { ...detail, session } }),
	respond: (path) => {
		if (path.endsWith('/contract')) {
			return jsonResponse({
				...contract,
				status: 'sent',
				signed: undefined,
				hasSignedPdf: false,
				voidRequests: undefined,
				openedAt: '2026-08-13T09:00:00Z',
				reminded: { at: '2026-08-16T15:00:00Z', by: 'Priyanka Venkataraman-Solberg', delivery: 'queued' },
				canRemind: true
			});
		}
		return fixture.respond!(path);
	}
};

/*
 * #2755: the birth before its outcome, the other tree the record draws. The
 * base's outcome is recorded, so its On call section is one line; here the
 * section holds the days and the gaps, and the facts carry the On call
 * tonight row. Every read is the base's answer.
 */
export const beforeTheBirth: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, before the birth outcome is recorded',
	component: bindPage(Page, {
		data: {
			...detail,
			birthOutcome: undefined,
			pregnancyEndedOn: undefined,
			// #3040: the header's Pregnancy cell draws on-call's opening day between the weeks and the due day.
			onCallWindow: { from: '2027-02-15', to: '2027-03-15' },
			tonight: { holders: [], isNobody: true },
			session
		}
	})
};

/*
 * #3040: the header after a loss draws no Born cell, and with a due day far
 * off, no weeks yet: a plain Due cell. The base's live birth is the Born cell.
 */
export const afterALoss: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, after a loss',
	component: bindPage(Page, { data: { ...detail, birthOutcome: 'loss', session } })
};

export const dueFarOff: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with a due day more than 40 weeks off',
	component: bindPage(Page, { data: { ...detail, birthOutcome: undefined, pregnancyEndedOn: undefined, dueDate: '2099-01-01', session } })
};

/*
 * #3398: a Refund took the amount paid below the issued Superbill's charges,
 * so the section carries the prompt to void it and issue a true one.
 */
export const withAnOutOfDateSuperbill: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with a Superbill out of date after a Refund',
	component: bindPage(Page, { data: { ...detail, session } }),
	respond: (path) => {
		if (!path.endsWith('/superbills')) return fixture.respond!(path);
		return jsonResponse({
			items: [
				{ superbillId: 'superbill-1', status: 'issued', reference: 'SB-9999', createdAt: '2027-03-01T16:00:00Z', issuedAt: '2027-03-02T16:00:00Z', lineCount: 3, totalCents: 450_000 }
			],
			amountPaidCents: 123_456,
			issuedChargesCents: 450_000,
			outOfDate: true
		});
	}
};

/*
 * #3040: the Client's number is on file, so the header draws its call link
 * beside "Message the Client". The base's Client has none.
 */
export const withAPhone: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with a phone number on file',
	component: bindPage(Page, { data: { ...detail, session } }),
	respond: (path) => (/\/clients\/client-1$/.test(path) ? jsonResponse({ ...clientRecord, phone: '5855550142' }) : fixture.respond!(path))
};

export const withACantDoRequest: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with a Doula who can’t do this one',
	respond: (path) =>
		path.endsWith('/cant-do') ? jsonResponse({ canAsk: false, requests: [cantDoRequest] }) : fixture.respond!(path)
};

/*
 * Typical 14-doula agency data (#1981), the screen this route's two table floors are
 * measured on (`typicalAgency.ts` says where each value comes from). Camille
 * Boyd's birth Engagement at a 14-doula agency, with one Doula on it:
 * five Visits so far, each logged by that Doula with a short note or none
 * (Nadia Haddad's World Engagement has eleven by its twentieth week), the
 * agency's own roster in the Visit pickers, and the ledger's ordinary
 * week -- Visits logged, a Contract sent, an Invoice raised. The long note,
 * the long names and the corrected birth outcome stay on the hostile
 * screen.
 */
const typicalClientName = nth(TYPICAL_CLIENTS, 0).name;
const typicalDoula = nth(TYPICAL_DOULAS, 2);
const typicalDetail: EngagementDetail = {
	...detail,
	clientName: nth(TYPICAL_CLIENTS, 0).givenName,
	clientDisplayName: typicalClientName,
	// #2004: a Client in care has a portal account, so the Messages
	// section reads her thread with its form behind one opener.
	clientPortalInviteStatus: 'accepted',
	hasCarePlan: true,
	hasHours: false,
	doulas: [{ staffId: typicalDoula.staffId, name: typicalDoula.name, openVisits: 0 }]
};
const typicalInvoices: Invoice[] = [
	{
		id: 'invoice-balance',
		contractId: 'contract-1',
		status: 'open',
		amountCents: 90_000,
		currency: 'usd',
		createdAt: '2026-10-09T15:00:00Z',
		raisedOn: '2026-10-09',
		dueOn: '2026-11-08',
		reference: '4F2C9A1B-0002',
		billingMode: 'stripe',
		refundedCents: 0,
		refundableCents: 0,
		reversible: false,
		// Late, as one of six in the demo Practice's book is: the widest status
		// a row draws, and the row that arrives open (#3034).
		daysOverdue: 9,
		paymentProcessing: false
	},
	{
		id: 'invoice-deposit',
		contractId: 'contract-1',
		status: 'paid',
		amountCents: 60_000,
		currency: 'usd',
		createdAt: '2026-08-20T15:00:00Z',
		raisedOn: '2026-08-20',
		dueOn: '2026-09-19',
		paidOn: '2026-08-24',
		reference: '4F2C9A1B-0001',
		billingMode: 'stripe',
		activePaymentId: 'payment-deposit',
		activePaymentKind: 'stripe',
		refundedCents: 15_000,
		refundableCents: 45_000,
		reversible: false,
		daysOverdue: 0,
		paymentProcessing: false
	},
	// #2241: a by-hand Payment reads its method and its recorder's note.
	{
		id: 'invoice-retainer',
		contractId: 'contract-1',
		status: 'paid',
		amountCents: 25_000,
		currency: 'usd',
		createdAt: '2026-08-16T15:00:00Z',
		raisedOn: '2026-08-16',
		dueOn: '2026-09-15',
		paidOn: '2026-08-21',
		reference: 'INV-0001',
		billingMode: 'by_hand',
		activePaymentId: 'payment-retainer',
		activePaymentKind: 'manual',
		activePaymentMethod: 'bank_transfer',
		activePaymentNote: 'Zelle from her partner, reference 0821, seen on the statement Aug 21.',
		refundedCents: 0,
		refundableCents: 25_000,
		reversible: true,
		daysOverdue: 0,
		paymentProcessing: false
	}
];
const typicalRoster = TYPICAL_STAFF.map((member) => ({
	...member,
	roles: [...member.roles],
	workStateReportedAt: '2026-09-08T15:00:00Z'
}));
const typicalNotes = [
	'Talked through comfort measures and what to pack.',
	'',
	// Two sentences, as a Doula writes up a Visit that covered something
	// (the demo Practice's are this long, #1999): longer than `--measure`,
	// the Notes cell's cap, so the floor below is measured on the widest
	// the column gets rather than on one short line.
	'Walked through the birth plan draft with her partner. She wants the lights low and music on in early labor, and her partner calls us when the contractions are five minutes apart.',
	'Feeding is going well.',
	''
];

export const typical: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with typical 14-doula agency data',
	typical: true,
	readyText: typicalClientName,
	component: bindPage(Page, { data: { ...typicalDetail, session } }),
	respond: (path) => {
		if (/\/engagements\/engagement-1$/.test(path)) return jsonResponse(typicalDetail);
		if (path.endsWith('/visit-assignees')) {
			return jsonResponse({
				items: TYPICAL_DOULAS.map(({ staffId, name, employmentType }) => ({
					staffId,
					name,
					employmentType,
					nameable: employmentType === 'employee'
				}))
			});
		}
		if (path.endsWith('/staff')) return jsonResponse({ members: typicalRoster, invitations: { items: [] } });
		// #2004: both Plans started, the Birth Plan answered in full and
		// read by the Client, and a short thread, as a Client weeks into
		// care has.
		if (path.endsWith('/plans/birth_plan')) {
			return jsonResponse({
				...birthPlan,
				answers: {
					'bp-atmosphere': 'Low lights and music.',
					'bp-support': 'Her partner',
					'bp-feeding': 'Breast'
				},
				clientAcknowledgedAt: '2026-10-03T15:00:00Z'
			});
		}
		if (path.endsWith('/plans/care_plan')) return jsonResponse(carePlan);
		if (path.includes('/messages')) {
			// #3031: a thread of real length, newest first as the BFF sends a
			// page: nine Messages over two months, three senders, the last two
			// the Client's and unanswered.
			const clientSays = (n: number, createdAt: string, body: string) => ({
				messageId: `message-${n}`,
				senderType: 'client',
				senderId: 'client-1',
				senderName: nth(TYPICAL_CLIENTS, 0).givenName,
				body,
				createdAt
			});
			const staffSays = (n: number, createdAt: string, body: string, doula: { staffId: string; name: string }) => ({
				messageId: `message-${n}`,
				senderType: 'staff',
				senderId: doula.staffId,
				senderName: doula.name,
				body,
				createdAt
			});
			const backupDoula = nth(TYPICAL_DOULAS, 3);
			return jsonResponse({
				items: [
					clientSays(9, '2026-10-08T10:00:00Z', 'The tightenings came every ten minutes for an hour this morning, then stopped. Is that something to tell you about?'),
					clientSays(8, '2026-10-08T02:15:00Z', 'Thursday works. Could we meet at 2 instead of noon?'),
					staffSays(7, '2026-10-07T21:00:00Z', 'Does Thursday still work for the visit?', typicalDoula),
					staffSays(6, '2026-10-02T14:20:00Z', 'Covering for the weekend. Call or message any time.', backupDoula),
					clientSays(5, '2026-10-02T13:05:00Z', 'Thank you for today. Should we pack the hospital bag now?'),
					staffSays(4, '2026-09-24T16:40:00Z', 'Very normal at this stage. Rest when you can.', typicalDoula),
					clientSays(3, '2026-09-24T12:30:00Z', 'Is it normal to feel more tired again this week?'),
					staffSays(2, '2026-09-10T15:00:00Z', 'Hi, I am on call for you from 37 weeks. Message me here any time.', typicalDoula),
					staffSays(1, '2026-09-10T14:55:00Z', 'Welcome. Your Contract is signed and your first Visit is booked.', typicalDoula)
				],
				hasMore: false
			});
		}
		if (path.includes('/visits')) {
			return jsonResponse({
				upcoming: [],
				items: typicalNotes.map((notes, index) => ({
					visitId: `visit-${index + 1}`,
					staffId: typicalDoula.staffId,
					staffName: typicalDoula.name,
					createdAt: `2026-09-${String(1 + index * 6).padStart(2, '0')}T15:00:00Z`,
					scheduledAt: `2026-09-${String(2 + index * 6).padStart(2, '0')}T15:00:00Z`,
					...(notes && { notes }),
					type: index === 3 ? 'postpartum' : 'prenatal'
				})),
				hasMore: false
			});
		}
		// #2146: the ledger's "Invoice raised", and the deposit before it,
		// paid: the Invoices table this screen measures, with every column
		// an Owner reads filled on the paid row.
		// #2829: the Contract's $4,500.00, billed in three Invoices so far,
		// with the rest still to bill.
		if (path.endsWith('/contract/invoices')) {
			return jsonResponse({
				items: typicalInvoices,
				hasMore: false,
				contractBilling: { contractId: 'contract-1', priceCents: 450_000, billedCents: 175_000, unbilledCents: 275_000 },
				owed: { owedCents: 90_000, overdueCents: 90_000, oldestOverdueOn: '2026-11-08' }
			});
		}
		// A contractor still on the birth, and one paid with a short note.
		if (path.endsWith('/doula-fees')) {
			return jsonResponse({
				items: [
					{
						attachmentId: 'attachment-1',
						staffId: typicalDoula.staffId,
						doulaName: typicalDoula.name,
						amountCents: 150_000,
						acceptedOn: '2026-08-02'
					},
					{
						attachmentId: 'attachment-2',
						staffId: nth(TYPICAL_DOULAS, 1).staffId,
						doulaName: nth(TYPICAL_DOULAS, 1).name,
						amountCents: 125_000,
						acceptedOn: '2026-05-02',
						endedOn: '2026-08-14',
						paid: {
							id: 'fee-payment-1',
							amountCents: 125_000,
							method: 'other',
							note: 'Zelle, reference DC-0814.',
							paidOn: '2026-08-30',
							recordedBy: nth(TYPICAL_STAFF, 0).name,
							recordedAt: '2026-08-30T15:00:00Z'
						}
					}
				]
			});
		}
		if (path.includes('/activity')) {
			return jsonResponse({
				items: ['visit_logged', 'invoice_raised', 'contract_sent', 'visit_logged', 'visit_scheduled'].map(
					(action, index) => ({
						subjectKind: 'engagement',
						subjectId: 'engagement-1',
						action,
						actorKind: 'staff',
						actorName: index % 2 === 0 ? typicalDoula.name : nth(TYPICAL_STAFF, 0).name,
						createdAt: `2026-10-${String(10 - index).padStart(2, '0')}T15:00:00Z`
					})
				),
				hasMore: false
			});
		}
		return fixture.respond!(path);
	}
};

const recordUrl = 'https://example.test/practices/practice-1/engagements/engagement-1';

// One section is open at a time (#3022), so a table's floor is measured on
// the typical screen that has its section open.
function typicalWithOpen(section: string, label: string): RouteVariant<RouteParameters> {
	return {
		...typical,
		name: `The Staff-side Engagement detail hub, with typical 14-doula agency data and the ${label} open`,
		url: `${recordUrl}#${section}`
	};
}

export const typicalWithVisitsOpen = typicalWithOpen('visits', 'Visits');
export const typicalWithInvoicesOpen = typicalWithOpen('invoices', 'Invoices');
export const typicalWithActivityOpen = typicalWithOpen('activity', 'Activity');
export const typicalWithDoulaFeesOpen = typicalWithOpen('doula-fees', 'Doula fees');

export const withHoursOpen: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with the Hours open',
	url: `${recordUrl}#hours`
};

export const withHoursAtCareEndOpen: RouteVariant<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, with the Hours open once care has ended',
	url: `${recordUrl}#hours`,
	respond: (path) => (path.endsWith('/hours') ? jsonResponse(hoursAtCareEnd) : fixture.respond!(path))
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Staff-side Engagement detail hub, as an Owner who is also a Doula',
	params: { practiceId: 'practice-1', engagementId: 'engagement-1' },
	url: 'https://example.test/practices/practice-1/engagements/engagement-1',
	pageData: { session },
	// The Engagement arrives as a prop now, from +page.ts's load (#695),
	// rather than through the cascade below. The route's `respond` still
	// answers it, harmlessly, for the same reason the URL builders stayed
	// exported: nothing else has to change if it ever moves back.
	// #268: the page reads `data.session` to decide which Visit controls a
	// reader can complete, so the fixture carries the Membership
	// practices/[practiceId]/+layout.ts merges in -- an Owner who is also a
	// Doula, the role that sees every control this route draws.
	component: bindPage(Page, { data: { ...detail, session } }),
	respond: (path) => {
		if (/\/engagements\/engagement-1$/.test(path)) return jsonResponse(detail);
		if (/\/clients\/client-1$/.test(path)) return jsonResponse(clientRecord);
		if (path.includes('/clients/client-1/notes')) return jsonResponse(notesPage);
		if (path.includes('/clients/client-1/activity')) return jsonResponse(clientActivity);
		if (path.endsWith('/cant-do')) return jsonResponse({ canAsk: false, requests: [] });
		if (path.endsWith('/visit-assignees')) return jsonResponse({ items: visitAssignees });
		// #3393: a draft, and an issued Superbill with its reference, so the
		// Prepare link and the Download PDF button are both measured.
		if (path.endsWith('/superbills')) {
			return jsonResponse({
				items: [
					{ superbillId: 'superbill-2', status: 'draft', createdAt: '2027-03-20T16:00:00Z', lineCount: 12, totalCents: 29_999_997 },
					{ superbillId: 'superbill-1', status: 'issued', reference: 'SB-9999', createdAt: '2027-03-01T16:00:00Z', issuedAt: '2027-03-02T16:00:00Z', lineCount: 3, totalCents: 450_000 },
					{
						superbillId: 'superbill-0',
						status: 'voided',
						reference: 'SB-9998',
						createdAt: '2027-02-01T16:00:00Z',
						issuedAt: '2027-02-02T16:00:00Z',
						voidedAt: '2027-02-10T16:00:00Z',
						voidReason: 'The dates of service were entered a week late, so the insurer would have refused every line of the claim.',
						lineCount: 2,
						totalCents: 300_000
					}
				],
				amountPaidCents: 450_000,
				issuedChargesCents: 450_000,
				outOfDate: false
			});
		}
		// #1093's panel: a live window with a primary and a narrowed
		// backup, one gap nobody is covering and one somebody is. Both
		// gap states are here on purpose -- the section renders them
		// differently, and a fixture holding only the covered one would
		// measure a screen with no hole in it.
		if (path.endsWith('/on-call')) return jsonResponse(onCallPanel);
		if (path.endsWith('/hours')) return jsonResponse(hours);
		if (path.includes('/visits')) {
			return jsonResponse({
				upcoming: [
					{
						visitId: 'visit-1',
						staffId: 'staff-1',
						staffName: 'Anne-Marie Ochieng-Whitfield',
						createdAt: '2026-08-05T00:00:00Z',
						scheduledAt: '2027-03-15T14:30:00Z',
						startedAt: '2027-03-15T14:42:00Z',
						durationMinutes: 95,
						notes:
							'She asked a lot of questions about pain management options and wants to keep her options open rather than commit to an unmedicated birth ahead of time. Her partner is nervous about the hospital transfer distance and would like a practice run of the drive before the due date. Follow up next visit on the birth plan draft she is writing.',
						// #281: this fixture's two rows carry the two Visit types the
						// screen renders with a different label -- 'birth' shares
						// postpartum's label-lookup path, so it earns no third row.
						type: 'postpartum',
						// #3934: the list on the next Visit, an open item at its longest and one done.
						takesListItems: true,
						listItems: [
							{ itemId: 'item-1', text: `https://example.org/${'car-seat-'.repeat(19)}`, addedBy: 'Anne-Marie Ochieng-Whitfield', addedByStaffId: 'staff-1', addedAt: '2026-12-17T15:00:00Z' },
							{ itemId: 'item-2', text: 'Night feeds', addedBy: 'Jordan Reyes', addedAt: '2026-12-17T15:00:00Z', doneBy: 'Jordan Reyes', doneAt: '2026-12-18T15:00:00Z' }
						]
					},
					{
						visitId: 'visit-2',
						staffId: 'staff-2',
						staffName: 'Jordan Reyes',
						createdAt: '2026-08-06T00:00:00Z',
						type: 'prenatal'
					}
				],
				items: [
					{
						visitId: 'visit-3',
						staffId: 'staff-2',
						staffName: 'Bo Ng',
						createdAt: '2026-07-01T00:00:00Z',
						scheduledAt: '2026-07-14T18:00:00Z',
						notes:
							'Covered for Anne-Marie, who was at a conference. Her week was rough: Braxton Hicks that kept her up two nights, and a call from her mother about coming to stay. We talked through which contractions are practice and which are not, and she wrote the five-one-one rule on the fridge. She was calm and funny by the end. Anne-Marie has the notes.',
						type: 'prenatal'
					}
				],
				hasMore: false
			});
		}
		if (path.includes('/messages')) return jsonResponse({ items: [], hasMore: false });
		// #2004: one Plan of each state the read view draws -- a Birth Plan
		// started and not yet read by the Client (its rows and its print
		// link), and a Care Plan not started (its empty state).
		if (path.endsWith('/plans/birth_plan')) return jsonResponse(birthPlan);
		if (path.includes('/plans/')) return jsonResponse('not found', 404);
		if (path.endsWith('/contract/invoices')) return jsonResponse({ items: [] });
		// #271: read alongside the Invoice list on every mount, whether or
		// not this Engagement currently has a Contract to bill against.
		if (path.endsWith('/payments/billing-mode')) return jsonResponse({ billingMode: 'stripe' });
		if (path.endsWith('/payments/payment-terms')) return jsonResponse({ netDays: 30, isDefault: true });
		// #1280: read the same way, so InvoiceSection's own "today" has
		// a real zone rather than mounting behind the "still loading" gap.
		if (path.endsWith('/timezone')) return jsonResponse({ timezone: 'America/New_York' });
		if (path.endsWith('/contract')) return jsonResponse(contract);
		// #1885: read only while there is no Contract, so this base never
		// asks; answered for the specs whose `/contract` is a 404, with both
		// kinds set, the state that leaves "Make a Contract" live.
		if (path.endsWith('/rates')) {
			return jsonResponse({
				rates: [
					{ kind: 'birth', amountCents: 150_000 },
					{ kind: 'postpartum', amountCents: 90_000 }
				],
				postpartumHours: {}
			});
		}
		if (path.endsWith('/offers')) return jsonResponse({ items: [] });
		if (path.endsWith('/doula-fees')) return jsonResponse({ items: doulaFees });
		if (path.endsWith('/staff')) return jsonResponse({ members: roster, invitations: { items: [] } });
		// #486: the same ledger treatment, last in this page's own sections.
		if (path.includes('/activity')) {
			return jsonResponse({
				items: [
					{
						subjectKind: 'engagement',
						subjectId: 'engagement-1',
						action: 'visit_logged',
						actorKind: 'staff',
						actorName: clientName,
						createdAt: '2026-08-05T00:00:00Z'
					},
					// #1423: the widest What-column sentence this ledger can
					// hold -- a birth outcome corrected, both sides dated, each
					// side in ADR-0015's own long wording.
					{
						action: 'birth_outcome_recorded',
						actorKind: 'staff',
						actorName: clientName,
						diff: {
							birthOutcomeBefore: 'unknown',
							birthOutcomeAfter: 'loss',
							pregnancyEndedOnBefore: '2027-03-04',
							pregnancyEndedOnAfter: '2027-03-05'
						},
						createdAt: '2026-08-06T00:00:00Z'
					}
				],
				hasMore: false
			});
		}
		throw new Error(`engagements/[engagementId] fixture: unmatched fetch path ${path}`);
	},
	readyText: clientName,
	variants: [withAnOutOfDateSuperbill, asDoula, asContractor, withNoRate, beforeTheBirth, afterALoss, dueFarOff, withAPhone, typical, typicalWithVisitsOpen, typicalWithInvoicesOpen, typicalWithActivityOpen, typicalWithDoulaFeesOpen, withHoursOpen, withHoursAtCareEndOpen, withACantDoRequest]
};
