/*
 * The Practice landing hub, as the continuum check sees it (#595).
 *
 * A Doula role keeps `roster`/`credit`/`connect`/`requests` all
 * `undefined` (see `canReadRoster`/`canReadConnect` in
 * `practiceLanding.ts`), so on her branch only offers, the client-count
 * probe, the awaiting-reply roll-up and the activity feed ever fetch --
 * `respondForPopulatedPractice` below answers the Owner's four blocks as
 * well, for the reason
 * written beside them. The session still carries #530's own URL as the
 * Practice's registered name, though since #2141 the hub's title is
 * "Overview" and does not print it, and an Offer's `terms` carries #537's
 * hyphenated double-barreled name where a Practice writes free text
 * about who it is offering the work to.
 *
 * That is one of the two trees the populated hub draws, and it is the
 * smaller one (#928). `canReadRoster`/`canReadConnect` are the same
 * Owner-or-Admin pair, so an Owner and an Admin read the identical hub
 * and a Doula reads a hub with none of the Owner's blocks. The Admin's
 * tree is the Owner's tree, so a variant for her would mount a screen
 * already measured.
 *
 * Three subjects are declared (#1621): the Doula's hub (the base), the
 * Owner's hub (`asOwner`), and the empty Practice of an Owner who has no
 * Client yet (`asOwnerWithNoClient`). The first two differ by session and
 * share one `respond`. The third differs by what the Practice holds, so
 * it has a `respond` of its own; the comment beside it says which way
 * that went and why the Doula's empty tree is not a fourth subject. The
 * contractor Doula's empty tree is one (#2273, `asContractorWithNoClient`):
 * it draws her Offers in place of the Owner's words and link.
 */
import { jsonResponse } from '#lib/testResponse.js';
import type { Offer } from '#lib/offer.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../routeFixture.js';
import { nth, TYPICAL_CLIENTS, TYPICAL_PRACTICE_NAME, TYPICAL_STAFF } from '../../typicalPilot.js';
import { onCallPanel } from './engagements/[engagementId]/page.fixture.js';
import Page from './+page.svelte';

export const practiceName =
	'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake';

export const offers: Offer[] = [
	{
		offerId: 'offer-1',
		state: 'offered',
		clientFirstInitial: 'P',
		clientArea: 'Rochester, NY',
		dueDate: '2027-03-01',
		amountCents: 450_000,
		terms: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
		employmentType: 'contractor',
		offeredAt: '2026-08-01T00:00:00Z',
		expiresAt: '2026-08-08T00:00:00Z',
		targetName: 'Anne-Marie Ochieng-Whitfield'
	}
];

/*
 * The hub with the Owner's blocks drawn -- Requests, Getting paid and
 * Your people, none of which a Doula is asked about and none of which had
 * ever been mounted at any width (#928). Since #2228 each is drawn only
 * where it asks something of her, so `respond` below answers each with
 * the state that does: Requests waiting, Stripe wanting more, expired
 * invitations. They sit in the primary column, not a rail. What it renders
 * that the base does not is this repo's own copy plus counts, so its
 * hostile content is in the counts themselves: the plural
 * expired-invitation Badge, the "30+ waiting" roll-up, the plural
 * Stripe-requirements sentence and the longest of the five Connect Badge
 * labels. Every one of those is chosen in `respond` below, where the
 * branch actually reads it.
 *
 * Owner rather than Admin only because a name has to say one of them. The
 * gates are `canReadRoster`/`canReadConnect`, both Owner-or-Admin, so the
 * two roles draw the same tree and the Admin's is not declared separately.
 */
export const asOwner: RouteVariant = {
	name: 'The Practice landing hub, as an Owner',
	// `isContractor` is not read here at all, so a contractor Doula and an
	// employee Doula meet the same hub -- the shared helper's own default
	// (`false`) is never overridden by either branch.
	pageData: practiceSession(['owner'], { practiceName })
};

/*
 * #2234: tonight's roster, every line the Who is free tonight block
 * draws at once -- one Doula on two births, a birth nobody covers, a
 * Doula who cannot be reached, and two who are free, with #537's long
 * double-barreled names.
 */
const onCallDoula = (staffId: string, name: string) => ({
	staffId,
	name,
	from: '2026-10-31',
	to: '2026-10-31',
	narrowed: false
});
const holds = (staffId: string, name: string) => ({ holders: [{ staffId, name }], isNobody: false });

export const tonightRoster = {
	from: '2026-10-31',
	to: '2026-10-31',
	today: '2026-10-31',
	rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 },
	windows: [
		{
			engagementId: 'engagement-1',
			clientName: 'Anne-Marie Ochieng-Whitfield',
			window: { start: '2026-10-10', end: '2026-11-14' },
			onCall: [onCallDoula('staff-1', 'Rowan Petrosyan-Abernathy')],
			gaps: [],
			unstaffedDays: [],
			uncovered: false,
			tonight: holds('staff-1', 'Rowan Petrosyan-Abernathy')
		},
		{
			engagementId: 'engagement-2',
			clientName: 'Quinn Estrada',
			window: { start: '2026-10-20', end: '2026-11-24' },
			onCall: [onCallDoula('staff-1', 'Rowan Petrosyan-Abernathy')],
			gaps: [],
			unstaffedDays: [],
			uncovered: false,
			tonight: holds('staff-1', 'Rowan Petrosyan-Abernathy')
		},
		{
			engagementId: 'engagement-3',
			clientName: 'Morgan Grier',
			window: { start: '2026-10-01', end: '2026-11-05' },
			onCall: [],
			gaps: [],
			unstaffedDays: [{ start: '2026-10-31', end: '2026-10-31' }],
			uncovered: true,
			tonight: { holders: [], isNobody: true }
		}
	],
	noWindow: [],
	doulas: [
		{ staffId: 'staff-2', name: 'Charlene Boateng-Okonkwo', births: [], unreachable: [], isOnCallTonight: false },
		{
			staffId: 'staff-3',
			name: 'Marisol Terrazas',
			births: [],
			unreachable: [
				{
					gapId: 'gap-1',
					engagementId: 'engagement-4',
					clientName: 'Camille Boyd',
					startsAt: '2026-10-31T22:00:00Z',
					endsAt: '2026-11-01T10:00:00Z',
					isCovered: false
				}
			],
			isOnCallTonight: false
		},
		{
			staffId: 'staff-1',
			name: 'Rowan Petrosyan-Abernathy',
			births: [
				{ engagementId: 'engagement-1', clientName: 'Anne-Marie Ochieng-Whitfield', covering: false },
				{ engagementId: 'engagement-2', clientName: 'Quinn Estrada', covering: false }
			],
			unreachable: [
				{
					gapId: 'gap-2',
					engagementId: 'engagement-6',
					clientName: 'Pat Lee',
					startsAt: '2027-01-10T15:00:00Z',
					endsAt: '2027-01-11T20:00:00Z',
					isCovered: false
				}
			],
			isOnCallTonight: true
		},
		{ staffId: 'staff-4', name: 'Joss Adeyemi', births: [], unreachable: [], isOnCallTonight: false }
	]
};

/*
 * Each read the hub makes on a Practice that has a Client, answered by
 * path. It is a named function and not a property of `fixture` because
 * two subjects call it (#1621): the base fixture, and through it
 * `asOwner`, use it as their whole `respond`; `asOwnerWithNoClient`
 * below answers one path itself and hands each other path to it.
 */
function respondForPopulatedPractice(path: string): Response {
	// #2508: declines on work nobody has, Owner and Admin only. A birth
	// with #537's double-barreled names on both sides, beside a
	// postpartum one declined by an address that never joined.
	if (path.includes('/visits/waiting')) {
		return jsonResponse({
			total: 5,
			datedCount: 3,
			undatedCount: 2,
			latestScheduledAt: '2026-12-20T15:00:00Z',
			items: [
				{ engagementId: 'engagement-4', clientName: 'Anne-Marie Ochieng-Whitfield', undatedCount: 1 },
				{ engagementId: 'engagement-6', clientName: 'Marisol Terrazas', undatedCount: 1 }
			],
			hasMore: false
		});
	}
	// #3157: a Doula's own Requests, one in each state the block draws -- a
	// refusal that is new, with a long reason and the double-barreled
	// names, an approval already read, and one still waiting.
	if (path.includes('/my-engagement-requests')) {
		return jsonResponse({
			items: [
				{
					requestId: 'my-request-1',
					clientId: 'client-1',
					clientName: 'Anne-Marie Ochieng-Whitfield',
					kind: 'birth',
					state: 'pending',
					requestedAt: '2026-12-08T15:00:00Z',
					isNew: false
				},
				{
					requestId: 'my-request-2',
					clientId: 'client-2',
					clientName: 'Marisol Terrazas',
					kind: 'birth',
					state: 'refused',
					requestedAt: '2026-12-01T15:00:00Z',
					decidedAt: '2026-12-09T15:00:00Z',
					decidedByName: 'Charlene Boateng-Okonkwo',
					reason: 'Another Doula already holds this Client, so please tell Marisol Terrazas to expect a call from the Practice',
					isNew: true
				},
				{
					requestId: 'my-request-3',
					clientId: 'client-3',
					clientName: 'Pat Lee',
					kind: 'postpartum',
					state: 'approved',
					requestedAt: '2026-12-01T15:00:00Z',
					decidedAt: '2026-12-02T15:00:00Z',
					decidedByName: 'Charlene Boateng-Okonkwo',
					isNew: false
				}
			],
			hasMore: false
		});
	}
	if (path.includes('/no-doula-yet')) {
		return jsonResponse({
			items: [
				{
					id: 'offer-declined-1',
					reason: 'declined',
					engagementId: 'engagement-4',
					clientName: 'Anne-Marie Ochieng-Whitfield',
					kind: 'birth',
					name: 'Charlene Boateng-Okonkwo',
					at: '2026-10-30T15:00:00Z'
				},
				{
					id: 'offer-declined-2',
					reason: 'declined',
					engagementId: 'engagement-5',
					clientName: 'Pat Lee',
					kind: 'postpartum',
					name: 'a.very.long.address.for.a.doula@persephone-birth-collective.example.org',
					at: '2026-10-29T15:00:00Z'
				}
			],
			hasMore: true
		});
	}
	if (path.includes('/offers')) {
		return jsonResponse({ items: offers });
	}
	// #455: the roll-up of Engagements whose thread's latest Message
	// came from the Client. One row long enough (the same double-barreled
	// name #537 already fixtures elsewhere) to exercise the block's own
	// overflow handling down to 320px (ADR-0024/0025).
	if (path.includes('/messages/awaiting-reply')) {
		return jsonResponse({
			items: [
				{
					engagementId: 'engagement-1',
					clientId: 'client-1',
					clientName: 'Anne-Marie Ochieng-Whitfield',
					lastMessageAt: '2026-08-01T00:00:00Z',
					newCount: 12
				}
			],
			hasMore: false
		});
	}
	if (path.includes('/invoices')) {
		return jsonResponse({
			items: [
				{
					id: 'invoice-1',
					engagementId: 'engagement-1',
					clientId: 'client-1',
					clientName: 'Anne-Marie Ochieng-Whitfield',
					reference: 'INV-0001',
					status: 'open',
					amountCents: 1_500_000,
					raisedOn: '2026-06-01',
					dueOn: '2026-06-15',
					daysOverdue: 339
				}
			],
			hasMore: false
		});
	}
	if (path.includes('/contracts')) {
		return jsonResponse({
			items: [
				{
					contractId: 'contract-1',
					engagementId: 'engagement-1',
					clientId: 'client-1',
					clientName: 'Renata Chiamaka Okonkwo-Adeyemi',
					engagementKind: 'birth',
					steppedOn: '2026-10-01',
					daysWaiting: 30,
					canRemind: true
				}
			],
			hasMore: false
		});
	}
	if (path.includes('/visits?')) {
		return jsonResponse({
			items: [
				{
					visitId: 'visit-1',
					engagementId: 'engagement-1',
					clientName: 'Anne-Marie Ochieng-Whitfield',
					staffName: 'Rowan Petrosyan-Abernathy',
					scheduledAt: '2026-12-20T15:00:00Z'
				}
			]
		});
	}
	// #2095: whether there is any Client at all.
	if (path.includes('/clients/count')) {
		return jsonResponse({ records: 2048 });
	}
	if (path.includes('/push-subscriptions')) {
		return jsonResponse({});
	}
	// #1533: answered here, not by the variant that asks, because a read
	// that fails draws no notice and the sweep would stay green about it.
	// Only `asOwnerWithNoSecondFactor` asks.
	if (path.includes('/second-factor-recommendation')) {
		return jsonResponse({ recommended: true });
	}
	// #486: the Recent-activity feed, with one row long enough to
	// exercise the ledger's own overflow handling (ADR-0024/0025) --
	// #530's own URL again, this time as the diff a Practice's own
	// edit produced.
	//
	// Since #2006 the What column names the row's subject: the first
	// row's Client, the second row's staff member (#1148), and nothing
	// for the third, a Practice row, which names a setting. Three rows
	// because the column renders three ways, per this repo's fixture
	// rule -- and each name is long on purpose, so the sweep measures
	// the sentence against a real Practice's longest names rather than
	// polite ones.
	//
	// Said plainly, since these answers are shared with the Doula's
	// session, which is the base fixture: a Doula never receives a
	// Membership row in production -- activitygate's membership Rule
	// admits an Owner and an Admin only -- so under her session this
	// row is a layout subject rather than a screen she would meet.
	if (path.includes('/activity')) {
		return jsonResponse({
			items: [
				{
					subjectKind: 'engagement',
					subjectId: 'engagement-1',
					subjectName: 'Renata Chiamaka Okonkwo-Adeyemi',
					action: 'contract_amount_repriced',
					actorKind: 'staff',
					actorName: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
					createdAt: '2026-08-01T00:00:00Z'
				},
				{
					subjectKind: 'membership',
					subjectId: 'staff-2',
					subjectName: 'Persephone Abernathy-Okonkwo',
					action: 'employment_type_changed',
					actorKind: 'staff',
					actorName: 'Marguerite Vandenberg-Whitfield',
					createdAt: '2026-07-30T00:00:00Z'
				},
				{
					subjectKind: 'practice',
					subjectId: 'practice-1',
					action: 'mfa_required_disabled',
					actorKind: 'staff',
					actorName: 'Marguerite Vandenberg-Whitfield',
					createdAt: '2026-07-29T00:00:00Z'
				}
			],
			hasMore: false
		});
	}
	/*
	 * The four blocks only an Owner or Admin reaches (#928). They are
	 * answered here, in the function the base fixture uses as its
	 * `respond`, rather than in a `respond` on the `asOwner` variant,
	 * because `loadPracticeLanding` never asks for any of them under a
	 * Doula's roles -- and because `block()` in `practiceLanding.ts`
	 * SWALLOWS a throw and renders "Could not load ..." instead. A
	 * variant carrying its own narrower `respond` that missed one of
	 * these would mount fewer blocks than it declared and the sweep
	 * would stay green, which is the failure this fixture is here to
	 * stop.
	 */
	if (/\/engagements\/[^/]+\/on-call/.test(path)) {
		return jsonResponse(onCallPanel);
	}
	if (path.includes('/on-call')) {
		return jsonResponse(tonightRoster);
	}
	if (path.includes('/staff')) {
		return jsonResponse({
			// A 14-doula agency is the pilot's own size, and four
			// invitations that have run out is what puts the Badge on the
			// block at all -- its plural label is the roster block's
			// longest line.
			members: Array.from({ length: 14 }, () => ({})),
			invitations: {
				items: [
					{ expired: true },
					{ expired: true },
					{ expired: true },
					{ expired: true },
					{ expired: false },
					{ expired: false }
				]
			}
		});
	}
	if (path.includes('/consultation-requests')) {
		return jsonResponse({
			items: Array.from({ length: 30 }, (_, index) => ({
				requestId: `consultation-${index}`,
				name: `Person ${index}`,
				email: `person${index}@example.com`,
				receivedAt: '2026-12-01T10:00:00Z',
				deleteOn: '2027-03-01T10:00:00Z'
			})),
			hasMore: true
		});
	}
	if (path.includes('/engagement-requests')) {
		// A page's worth and more behind it, which is what makes the
		// Badge read "30+ waiting" -- the widest this label ever gets
		// (`RequestHealth.hasMore` exists for exactly this).
		return jsonResponse({
			items: Array.from({ length: 30 }, (_, index) => ({ requestId: `request-${index}` })),
			hasMore: true
		});
	}
	if (path.includes('/payments/connect')) {
		// `onboarding_incomplete` is the longest of the five Badge
		// labels this hub can draw, and three outstanding requirements
		// is what puts the plural sentence above it.
		return jsonResponse({
			status: 'onboarding_incomplete',
			cardPaymentsStatus: 'inactive',
			payoutsStatus: 'inactive',
			requirementsDue: [
				'individual.verification.document',
				'external_account',
				'business_profile.url'
			]
		});
	}
	// #1589: the Getting paid card reads the billing mode beside the Connect
	// status. A Practice that has not chosen one answers with no
	// `billingMode`, which is the state the card asks in. This path holds
	// `/billing`, so it is answered before the Credits branch below.
	if (path.includes('/billing-needs-you')) {
		return jsonResponse({
			tasks: [{ id: 'task-1', payerName: 'New York State Medicaid fee-for-service', assignedTo: 'Charlene Boateng-Okonkwo' }],
			rejections: [{ id: 'enrollment-1', payerName: 'New York State Medicaid fee-for-service', transactionType: 'remittance', note: '' }],
			dates: [
				{ kind: 'certification_statement', staffId: 'staff-2', doulaName: 'Charlene Boateng-Okonkwo', payerName: '', dueOn: '2027-02-28', daysLeft: 18 }
			]
		});
	}
	if (path.includes('/payments/billing-mode')) {
		return jsonResponse({});
	}
	if (path.includes('/billing')) {
		return jsonResponse({ balance: 1284, ledger: { items: [], hasMore: false } });
	}
	throw new Error(`practices/[practiceId] fixture: unmatched fetch path ${path}`);
}

/*
 * The empty Practice: the first screen a new Owner sees after signup, and
 * a tree that neither subject above draws (#1621). `/clients/count`
 * reads no record (#2095), so `OverviewHub` draws its `empty` snippet in
 * place of `primary`, `secondary` and `feed`: the level-1 heading, one sentence
 * and one link. The heading no longer names the Practice (#2141), so the
 * hostile content of this screen is the Credits sentence; the session
 * keeps the fixture's own `practiceName` all the same.
 *
 * This variant is a state of the data and not a second caller. The empty
 * state replaces the whole tree, so one mount cannot hold an empty
 * Practice and a populated one, and ADR-0025's row-set rule (an array's
 * empty and non-empty state) is met by a variant here.
 *
 * Which way `respond` went: this variant carries its own, because the one
 * answer that differs is in `respond`, and a variant's `respond` is a
 * replacement and not a merge. It answers `/clients/count` itself and hands
 * each other path to the base's function. The hub makes the other eight
 * reads for an Owner on an empty Practice too (`/offers`, `/staff`,
 * `/billing`, `/payments/connect`, `/engagement-requests`, `/activity`,
 * `/messages/awaiting-reply`, `/push-subscriptions`), and `block()`
 * swallows an unanswered one. The empty state draws one of them: the
 * Credit balance, in the sentence #1612 puts above the link, which says
 * no number when `/billing` cannot be read. A narrower `respond` here
 * would mount that shorter sentence and the sweep would stay green
 * (#928). No second copy of the other answers exists: a path that a
 * later ticket adds to the base is answered here with no second edit, and
 * an unmatched path still throws the base's error.
 *
 * `/billing` is the second path this variant answers itself. The base's
 * balance has no signup bonus on its ledger, so the sentence would say
 * "1284 Credits"; a Practice that has just signed up holds the bonus
 * alone, and its "3 Welcome credits" is the longer of the two forms, so
 * that is the one measured here (#1621's triage).
 *
 * No variant for a Doula on an empty Practice, on purpose. The `empty`
 * snippet reads the session only through the balance, and her sentence
 * has no number, which makes her tree a strict subset of this one.
 */
export const asOwnerWithNoClient: RouteVariant = {
	name: 'The Practice landing hub, as an Owner with no Client yet',
	pageData: practiceSession(['owner'], { practiceName }),
	respond: (path) => {
		if (path.includes('/clients/count')) return jsonResponse({ records: 0 });
		if (path.includes('/consultation-requests')) return jsonResponse({ items: [], hasMore: false });
		if (path.includes('/billing') && !path.includes('/billing-needs-you') && !path.includes('/billing-mode')) {
			return jsonResponse({
				balance: 3,
				ledger: {
					items: [{ origin: 'signup_bonus', quantity: 3, createdAt: '2026-10-01T00:00:00Z' }],
					hasMore: false
				}
			});
		}
		return respondForPopulatedPractice(path);
	}
};

/*
 * The empty Overview of a contractor Doula who holds neither Owner nor
 * Admin (#2273): a tree of its own, not a subset of the Owner's above.
 * She is refused a Client of her own (ADR-0017), so in place of the
 * Owner's words, Credit sentence and **Add your first Client** it says
 * that work reaches her as an Offer, and draws the Offers that wait on
 * her, with Accept and Decline. Her session is the base's Doula with
 * `isContractor` set; `isAmbientContractor` is what the page branches on.
 *
 * Which way `respond` went: its own, for the one path that differs,
 * `/clients/count` with no record, and every other path handed to the
 * base's function, as `asOwnerWithNoClient` does and for the same
 * reason. The base's `/offers` holds one open Offer, so the inbox is
 * measured with a row in it.
 */
export const asContractorWithNoClient: RouteVariant = {
	name: 'The Practice landing hub, as a contractor Doula with no Client yet',
	pageData: {
		session: { ...practiceSession(['doula'], { practiceName }).session, isContractor: true }
	},
	respond: (path) => {
		if (path.includes('/clients/count')) return jsonResponse({ records: 0 });
		if (path.includes('/consultation-requests')) return jsonResponse({ items: [], hasMore: false });
		return respondForPopulatedPractice(path);
	}
};

/*
 * The Getting paid card with no Stripe account (#1589): a sentence and one
 * link in place of a Badge, and the longest words that card carries (the
 * Owner's four sentences). The base answers `onboarding_incomplete`, so this
 * variant restates `/payments/connect` and hands every other path to the
 * base's function -- a replacement, not a merge, as with the variant above,
 * and for the same reason: `block()` swallows an unanswered path.
 */
export const asOwnerNotConnected: RouteVariant = {
	name: 'The Practice landing hub, as an Owner whose Practice has no Stripe account',
	pageData: practiceSession(['owner'], { practiceName }),
	respond: (path) => {
		if (path.includes('/payments/connect')) {
			return jsonResponse({
				status: 'not_connected',
				cardPaymentsStatus: 'inactive',
				payoutsStatus: 'inactive',
				requirementsDue: []
			});
		}
		return respondForPopulatedPractice(path);
	}
};

/*
 * The notice that recommends a second factor (#1533): an Owner whose
 * session has none, at a Practice past First Value. It is the first thing
 * in the primary column, so the sweep measures its heading, its list of
 * five acts and its two controls at 320px.
 */
export const asOwnerWithNoSecondFactor: RouteVariant = {
	name: 'The Practice landing hub, as an Owner with no second factor',
	pageData: practiceSession(['owner'], { practiceName, secondFactor: false })
};

/*
 * Typical pilot data (#1981), the screen this route's activity ledger floor
 * is measured on (`typicalPilot.ts` says where each value comes from): an
 * Owner's hub at a 14-doula agency, its name the agency's own, and a page
 * of the week's activity -- Visits logged, a Contract sent, an Invoice
 * raised, a Visit scheduled, and the roster changes an Owner sees, among
 * them the employment type change the World has Renata make for Kimiko
 * Nakashima. Every other block is the base's answer.
 */
const typicalActivity = [
	{ action: 'visit_logged', actor: 3 },
	{ action: 'contract_sent', actor: 0 },
	{ action: 'invoice_raised', actor: 1 },
	{ action: 'visit_scheduled', actor: 5 },
	{ action: 'visit_logged', actor: 8 },
	{ action: 'joined', actor: 0, subject: 12 },
	{ action: 'employment_type_changed', actor: 0, subject: 11 },
	{ action: 'roles_changed', actor: 0, subject: 1 }
].map(({ action, actor, subject }, index) => ({
	subjectKind: subject === undefined ? 'engagement' : 'membership',
	subjectId: subject === undefined ? `engagement-${index + 1}` : nth(TYPICAL_STAFF, subject).staffId,
	// #2006: an Engagement's row names its Client; since #2095 by the full
	// name, the conversation name and the family name, so two Clients with
	// one first name read apart. A Membership row names the staff member.
	subjectName: subject === undefined ? nth(TYPICAL_CLIENTS, index).name : nth(TYPICAL_STAFF, subject).name,
	action,
	actorKind: 'staff',
	actorName: nth(TYPICAL_STAFF, actor).name,
	createdAt: `2026-10-${String(11 - index).padStart(2, '0')}T15:00:00Z`
}));

export const typical: RouteVariant = {
	name: 'The Practice landing hub, as an Owner, with typical pilot data',
	typical: true,
	pageData: practiceSession(['owner', 'doula'], { practiceName: TYPICAL_PRACTICE_NAME }),
	readyText: 'Overview',
	respond: (path) => {
		if (path.includes('/activity')) return jsonResponse({ items: typicalActivity, hasMore: true, nextCursor: 'cursor-1' });
		return respondForPopulatedPractice(path);
	}
};

export const fixture: RouteFixture = {
	name: 'The Practice landing hub, as a Doula',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1',
	pageData: practiceSession(['doula'], { practiceName }),
	respond: respondForPopulatedPractice,
	readyText: 'Overview',
	variants: [asOwner, asOwnerWithNoClient, asContractorWithNoClient, asOwnerNotConnected, asOwnerWithNoSecondFactor, typical]
};
