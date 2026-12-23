/**
 * What the Practice landing page shows, and to whom (#423).
 *
 * The page is archetype B -- the overview hub -- and it is Tasha Bell's
 * abandon point in `docs/journeys/evaluator-doula.md`: "an empty filing
 * cabinet, not proof". So the zero-Client case is a first-class result
 * here, not a branch the page happens to take.
 *
 * The role gates below mirror `api/main.go` exactly. They are UX only --
 * `ownerAndAdmin` and `RequireOwner` on the BFF are what actually refuse
 * -- but a region that renders and then 403s is worse than one that never
 * renders, so the page asks only for what the caller may have.
 */
import { isOpen, loadInbox, type Offer } from './offer.js';
import { apiErrorMessage } from './apiErrorMessage.js';
import { loadPendingRequests, type PendingRequestItem } from './engagementRequest.js';
import { loadConsultationRequests, type ConsultationRequestItem } from './consultationRequest.js';
import { loadClientCount } from './client.js';
import { loadWaitingVisits, type WaitingVisits } from './waitingVisits.js';
import { loadBillingNeeds, type BillingNeeds } from './billingNeeds.js';
export type { Fetcher } from './fetcher.js';
import { creditCount, loadBalance } from './billing.js';
import { loadConnectStatus, type ConnectStatus } from './payments.js';
import { loadBillingMode, type BillingMode } from './invoice.js';
import type { Fetcher } from './fetcher.js';
import { hasSecondFactor, isDoula, isOwner } from './roles.js';
import type { Roster } from './onCall.js';
import type { PracticeInvoice } from './invoice.js';
import type { ContractListItem } from './contract.js';
import type { ScheduledVisit } from './visitSchedule.js';
import { loadNextVisits, loadOverdueInvoices, loadUnsignedContracts } from './overview.js';
import { opensOnMine } from './roles.js';
import type { CursorPage } from './paginatedList.svelte.js';
import type { FamilypickWaiting, MessageAwaitingReplyItem, OfferNoDoula } from './bff.generated.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';

const NO_DOULA = 'GET /api/practices/{practiceId}/no-doula-yet' as const;
const FAMILY_PICKS = 'GET /api/practices/{practiceId}/family-picks-waiting' as const;
const AWAITING_REPLY = 'GET /api/practices/{practiceId}/messages/awaiting-reply' as const;
const SECOND_FACTOR = 'GET /api/practices/{practiceId}/second-factor-recommendation' as const;
const CLOSE_SECOND_FACTOR = 'POST /api/practices/{practiceId}/second-factor-recommendation/close' as const;
const STAFF = 'GET /api/practices/{practiceId}/staff' as const;
const ON_CALL = 'GET /api/practices/{practiceId}/on-call' as const;

/*
 * How the roster is doing: people in, and addresses still waiting.
 */
export interface RosterHealth {
	members: number;
	pendingInvitations: number;
	/** Pending invitations already past `expiresAt`. They need inviting
	 * again or revoking, and nothing else on the page would say so. */
	expiredInvitations: number;
}

export interface CreditHealth {
	balance: number;
	/** The balance in words, "3 Welcome credits" or "N Credits"
	 * (`creditCount`, #1612), for the empty Practice's sentence. */
	count: string;
}

/*
 * How many Requests are waiting on a decision. A count, not the rows: the
 * hub says somebody is stopped and hands off to the inbox (#503), which
 * is where a decision is actually made. `hasMore` travels because the
 * count is one page deep -- a Practice with more than a page of waiting
 * Requests reads as "30+", which is honest rather than wrong.
 */
export interface RequestHealth {
	count: number;
	hasMore: boolean;
}

export interface PendingRequestsHealth extends RequestHealth {
	items: PendingRequestItem[];
}

export interface ConsultationRequestsHealth extends RequestHealth {
	items: ConsultationRequestItem[];
}

export interface ConnectHealth {
	status: ConnectStatus;
	requirementsDue: string[];
	/**
	 * How the Practice bills (#1589), from the same read the Getting paid
	 * screen makes (`loadBillingMode`), kept on the Connect block because
	 * only the Getting paid card uses it. `'unchosen'` is a Practice that
	 * has not answered yet; `'unavailable'` is a read that failed, which
	 * shows the card rather than hiding it.
	 */
	billingMode: BillingMode | 'unchosen' | 'unavailable';
}

/** Whether the overview draws the Getting paid card (#1589). A Practice
 * that bills by hand answered the question, and a card that goes on
 * showing what it did not do reads its use back to it (ADR-0048) -- so
 * it is not drawn in any Connect state. Nor is it drawn once Stripe takes
 * payments and wants nothing more (#2228): the Overview shows what needs
 * her, and the Getting paid screen in Settings still says how it stands. */
export function isConnectCardShown(connect: Block<ConnectHealth>): connect is ConnectHealth | 'unavailable' {
	if (connect === undefined) return false;
	if (connect === 'unavailable') return true;
	if (connect.billingMode === 'by_hand') return false;
	return connect.status !== 'active' || connect.requirementsDue.length > 0;
}

/*
 * #2228: the Overview's other two blocks, drawn only where they ask
 * something of her. With nothing to ask they would repeat the top bar's
 * Staff and the Requests inbox, and each would be one more thing on the
 * page at once (Hick's Law). A read that failed still draws its block,
 * so the failure is said rather than hidden.
 */
export function isRosterBlockShown(roster: Block<RosterHealth>): roster is RosterHealth | 'unavailable' {
	return roster === 'unavailable' || (roster !== undefined && roster.expiredInvitations > 0);
}

export function isRequestBlockShown(requests: Block<RequestHealth>): requests is RequestHealth | 'unavailable' {
	return requests === 'unavailable' || (requests !== undefined && requests.count > 0);
}

/** One line of work nobody has yet (#2508, #2596): a declined Offer, or the Doula
 * taken off it. No Doula on the
 * Engagement and no Offer open on it. */
export type NoDoulaItem = OfferNoDoula;

/**
 * The newest page of work without a Doula, and whether more lie past it.
 */
export interface NoDoulaHealth {
	items: NoDoulaItem[];
	hasMore: boolean;
}

export function isNoDoulaBlockShown(declined: Block<NoDoulaHealth>): declined is NoDoulaHealth | 'unavailable' {
	return declined === 'unavailable' || (declined !== undefined && declined.items.length > 0);
}

async function loadNoDoula(fetcher: Fetcher, practiceId: string): Promise<NoDoulaHealth> {
	const response = await fetcher(...routeRequest(NO_DOULA, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const page = await readRoute(NO_DOULA, response);
	return { items: page.items, hasMore: page.hasMore };
}

/**
 * One Client whose family picked a Doula, or was asked to, and who needs an
 * Owner or an Admin (#4367).
 */
export type FamilyPickWaiting = FamilypickWaiting;

async function loadFamilyPicks(fetcher: Fetcher, practiceId: string): Promise<FamilyPickWaiting[]> {
	const response = await fetcher(...routeRequest(FAMILY_PICKS, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const page = await readRoute(FAMILY_PICKS, response);
	return page.items;
}

/**
 * Who is free tonight (#2234), from the on-call roster for today in the
 * Practice's own zone. Free is on call for no birth tonight and has no gap in
 * force tonight; nothing records who is at a birth now (#428).
 */
export interface TonightHealth {
	onCall: { staffId: string; name: string; clients: string[] }[];
	free: { staffId: string; name: string }[];
	away: { staffId: string; name: string }[];
	uncovered: string[];
	doulas: number;
}

export function tonightFrom(roster: Roster): TonightHealth {
	const onCall = new Map<string, { staffId: string; name: string; clients: string[] }>();
	const holders = roster.windows.flatMap((window) =>
		(window.tonight?.holders ?? []).map((holder) => ({ holder, clientName: window.clientName }))
	);
	for (const { holder, clientName } of holders) {
		const entry = onCall.get(holder.staffId) ?? { staffId: holder.staffId, name: holder.name, clients: [] };
		entry.clients.push(clientName);
		onCall.set(holder.staffId, entry);
	}
	const isAway = (doula: Roster['doulas'][number]) => doula.unreachable.length > 0;
	const away = roster.doulas.filter((doula) => isAway(doula));
	return {
		onCall: onCall.values().toArray(),
		free: roster.doulas
			.filter((doula) => !doula.isOnCallTonight && !isAway(doula) && !onCall.has(doula.staffId))
			.map((doula) => ({ staffId: doula.staffId, name: doula.name })),
		away: away.map((doula) => ({ staffId: doula.staffId, name: doula.name })),
		uncovered: roster.windows.filter((window) => window.tonight?.isNobody).map((window) => window.clientName),
		doulas: roster.doulas.length
	};
}

/** Drawn for a Practice with more than one Doula: a solo Practice's
 * answer is always herself. A failed read still draws the block. */
export function isTonightBlockShown(tonight: Block<TonightHealth>): tonight is TonightHealth | 'unavailable' {
	if (tonight === undefined) return false;
	if (tonight === 'unavailable') return true;
	return tonight.doulas > 1;
}

/**
 * One Engagement whose thread's latest Message came from the Client --
 * awaiting a staff reply (#455). Computed server-side from thread
 * authorship, not read state: ADR-0028 (#454) settled that there is no
 * notification bell, and read state is inherently per-person while this
 * roll-up is Practice-scoped.
 */
export type WaitingOnReply = MessageAwaitingReplyItem;

/** One page of #455's roll-up, cursor-paginated on its own -- like
 * `loadActivityPage` in `activityEntry.ts`, unlike the one-shot
 * blocks `loadPracticeLanding` merges below. A Practice with more
 * Engagements waiting than one page holds needs "Load more", not a
 * silently truncated list, so it is not folded into `PracticeLanding`. */
export async function loadWaitingOnReplyPage(
	fetcher: Fetcher,
	practiceId: string,
	cursor: string
): Promise<CursorPage<WaitingOnReply>> {
	const response = await fetcher(routePath(AWAITING_REPLY, { practiceId }, cursor ? new URLSearchParams({ cursor }) : undefined));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(AWAITING_REPLY, response);
}

/**
 * One best-effort block. `undefined` means the caller's roles do not
 * reach it, so the block is not drawn at all; `'unavailable'` means she
 * may see it and the endpoint failed, so the block says so rather than
 * disappearing and leaving her to guess whether she has any credits.
 */
export type Block<T> = T | 'unavailable' | undefined;

export interface PracticeLanding {
	practiceName: string;
	roles: string[];
	/** Only the Offers still awaiting an answer. `loadInbox` also returns
	 * decided ones; they belong on the Offers screen, not on a hub whose
	 * primary region is "what needs me today". */
	openOffers: Offer[];
	/** Whether the caller holds any Offer here, open or decided: what keeps the
	 * inbox drawn on a Practice with nobody else on Staff. */
	hasOffers: boolean;
	hasClients: boolean;
	roster: Block<RosterHealth>;
	credit: Block<CreditHealth>;
	connect: Block<ConnectHealth>;
	requests: Block<PendingRequestsHealth>;
	/**
	The Consultation Requests waiting, counted as `requests` is (#3177).
	*/
	consultationRequests: Block<ConsultationRequestsHealth>;
	declined: Block<NoDoulaHealth>;
	familyPicks: Block<FamilyPickWaiting[]>;
	/*
	 * What claims billing asks of an Owner or Admin (#3471).
	 */
	billingNeeds: Block<BillingNeeds>;
	tonight: Block<TonightHealth>;
	/**
	The on-call roster the Overview's cover gaps and time away read; every Staff member may read it, and the BFF narrows it to what she may see.
	*/
	onCallRoster: Block<Roster>;
	/**
	The Invoices past due, for every Staff member but a contractor, whom the BFF refuses the Practice-wide book.
	*/
	overdueInvoices: Block<PracticeInvoice[]>;
	/**
	The Contracts sent and not yet signed, narrowed by the BFF to the ones she may read.
	*/
	unsignedContracts: Block<ContractListItem[]>;
	nextVisits: Block<ScheduledVisit[]>;
	waiting: Block<WaitingVisits>;
	/** Whether the hub shows the notice that recommends a second factor
	 * (#1533). The BFF decides it; see `isSecondFactorRecommended`. */
	secondFactorRecommended: boolean;
}

/** Who is asked about the second-factor notice (#1533): an Owner whose
 * session has no second factor. `GET .../second-factor-recommendation`
 * is Owner-only, and it never recommends to a session that has one, so
 * nobody else is asked. */
export function canBeRecommendedASecondFactor(session: { roles: string[]; secondFactor?: boolean }): boolean {
	return isOwner(session) && !hasSecondFactor(session);
}

/** Whether the notice shows. A failed read shows nothing: the notice is a
 * recommendation, and the five acts that need a second factor say so on
 * their own screens whatever this answers. */
async function isSecondFactorRecommended(fetcher: Fetcher, practiceId: string): Promise<boolean> {
	try {
		const response = await fetcher(...routeRequest(SECOND_FACTOR, { practiceId }));
		if (!response.ok) return false;
		const body = await readRoute(SECOND_FACTOR, response);
		return body.recommended;
	} catch {
		return false;
	}
}

/** Closes the notice for every act on the list she has reached now
 * (#1533). The BFF keeps the close, so it holds on every device and
 * after sign-out, and the notice comes back once at each new act. */
export async function closeSecondFactorRecommendation(fetcher: Fetcher, practiceId: string): Promise<void> {
	const response = await fetcher(...routeRequest(CLOSE_SECOND_FACTOR, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
}

/*
 * `GET .../staff` and `GET .../billing` are `ownerAndAdmin`.
 */
export function canReadRoster(roles: string[]): boolean {
	return roles.includes('owner') || roles.includes('admin');
}

/** `GET .../payments/connect` is Owner-or-Admin, the same pair as the
 * roster (#267): ADR-0008's read table gives Stripe Connect state to the
 * Admin for the reason it already gives her Invoice history -- this is
 * the state of the rail those Invoices are paid on. Kept as its own
 * function rather than folded into `canReadRoster` because the two
 * answer about different endpoints, and one of them may narrow again. */
export function canReadConnect(roles: string[]): boolean {
	return roles.includes('owner') || roles.includes('admin');
}

/** Resolves a best-effort block: its value, or `'unavailable'` when the
 * endpoint refused or the network did. Only the best-effort blocks
 * use this; a failure in the critical path still fails the page. */
async function block<T>(load: () => Promise<T>): Promise<Block<T>> {
	try {
		return await load();
	} catch {
		return 'unavailable';
	}
}

// A billing mode that cannot be read does not take the Connect block down
// with it: the card is shown, not hidden (#1589).
async function readBillingMode(
	fetcher: Fetcher,
	practiceId: string
): Promise<ConnectHealth['billingMode']> {
	try {
		return (await loadBillingMode(fetcher, practiceId)) ?? 'unchosen';
	} catch {
		return 'unavailable';
	}
}

async function readOffers(fetcher: Fetcher, practiceId: string): Promise<{ open: Offer[]; any: boolean }> {
	const offers = await loadInbox(fetcher, practiceId);
	return { open: offers.filter((offer) => isOpen(offer)), any: offers.length > 0 };
}


// The pending/expired invitation counts are read off the roster's first
// page only (#446 paginates invitations at 30/page): undercounting past
// that is an accepted approximation for a 14-doula pilot practice, not a
// promise this is exact for an unbounded invitation history.
async function loadRoster(fetcher: Fetcher, practiceId: string): Promise<RosterHealth> {
	const response = await fetcher(...routeRequest(STAFF, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const roster = await readRoute(STAFF, response);
	return {
		members: roster.members.length,
		pendingInvitations: roster.invitations.items.length,
		expiredInvitations: roster.invitations.items.filter((invitation) => invitation.expired).length
	};
}

// No days named, so the BFF answers for today in the Practice's own zone,
// whatever zone the phone reading it is in.
async function loadTonightRoster(fetcher: Fetcher, practiceId: string): Promise<Roster> {
	const response = await fetcher(...routeRequest(ON_CALL, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(ON_CALL, response);
}

/**
 * Loads everything the hub draws, in one call.
 *
 * `session` is `practices/[practiceId]/+layout.ts`'s already-resolved
 * Membership (#835), not fetched again here -- its `roles` still decide
 * which of the other requests are even allowed, so the hub costs one
 * round trip rather than two.
 */
export async function loadPracticeLanding(
	fetcher: Fetcher,
	practiceId: string,
	session: {
		practiceName: string;
		roles: string[];
		secondFactor?: boolean;
		staffId?: string;
		timezone?: string;
		isContractor?: boolean;
		hasOtherDoulas?: boolean;
	}
): Promise<PracticeLanding> {
	const { roles } = session;
	const roleSession = { roles, isContractor: session.isContractor ?? false, hasOtherDoulas: session.hasOtherDoulas };
	const roster = block(() => loadTonightRoster(fetcher, practiceId));
	const now = new Date();

	const [offers, clientCount, staff, credit, connect, requests, consultationRequests, declined, tonight, waiting, billingNeeds, familyPicks, secondFactorRecommended, onCallRoster, overdueInvoices, unsignedContracts, nextVisits] = await Promise.all([
		// An Offer goes to a Doula (#2141), so a caller without the role has
		// none to answer and the hub draws no inbox for her: nothing to read.
		isDoula(session) ? readOffers(fetcher, practiceId) : { open: [], any: false },
		// One row from the BFF (#2095), where this was a whole page of the
		// list read to learn whether it was empty.
		loadClientCount(fetcher, practiceId),
		canReadRoster(roles) ? block(() => loadRoster(fetcher, practiceId)) : undefined,
		canReadRoster(roles)
			? block(async () => {
					const balance = await loadBalance(fetcher, practiceId);
					return { balance: balance.balance, count: creditCount(balance) };
				})
			: undefined,
		canReadConnect(roles)
			? block(async () => {
					const [status, billingMode] = await Promise.all([
						loadConnectStatus(fetcher, practiceId),
						readBillingMode(fetcher, practiceId)
					]);
					return { status: status.status, requirementsDue: status.requirementsDue, billingMode };
				})
			: undefined,
		// Same Owner/Admin gate the inbox endpoint itself holds -- a Doula
		// cannot decide a Request, so she is not told one is waiting here.
		canReadRoster(roles)
			? block(async () => {
					const page = await loadPendingRequests(fetcher, practiceId);
					return { count: page.items.length, hasMore: page.hasMore, items: page.items };
				})
			: undefined,
		// The inbox is Owner and Admin only (#3177), as the Requests above.
		canReadRoster(roles)
			? block(async () => {
					const page = await loadConsultationRequests(fetcher, practiceId, '', true);
					return { count: page.items.length, hasMore: page.hasMore, items: page.items };
				})
			: undefined,
		// The BFF's own Owner/Admin gate (#2508): only they put a Doula on.
		canReadRoster(roles) ? block(() => loadNoDoula(fetcher, practiceId)) : undefined,
		canReadRoster(roles) ? tonightOf(roster) : undefined,
		canReadRoster(roles) ? block(() => loadWaitingVisits(fetcher, practiceId)) : undefined,
		canReadRoster(roles) ? block(() => loadBillingNeeds(fetcher, practiceId)) : undefined,
		canReadRoster(roles) ? block(() => loadFamilyPicks(fetcher, practiceId)) : undefined,
		canBeRecommendedASecondFactor(session)
			? isSecondFactorRecommended(fetcher, practiceId)
			: false,
		roster,
		// A member who is only a Doula (#3761) opens on her own work: no Practice
		// money, and only her Clients' unsigned Contracts (the list's own
		// `mine`). What she may read elsewhere stays as ADR-0008 has it.
		canReadRoster(roles) ? block(() => loadOverdueInvoices(fetcher, practiceId)) : undefined,
		block(() => loadUnsignedContracts(fetcher, practiceId, !canReadRoster(roles))),
		session.staffId && session.timezone
			? block(() =>
					loadNextVisits(fetcher, practiceId, session.timezone!, now, opensOnMine(roleSession) ? session.staffId : undefined)
				)
			: undefined
	]);

	return {
		practiceName: session.practiceName,
		roles,
		openOffers: offers.open,
		hasOffers: offers.any,
		hasClients: clientCount.records > 0,
		roster: staff,
		credit,
		connect,
		requests,
		consultationRequests,
		declined,
		familyPicks,
		tonight,
		onCallRoster,
		overdueInvoices,
		unsignedContracts,
		nextVisits,
		waiting,
		billingNeeds,
		secondFactorRecommended
	};
}

async function tonightOf(roster: Promise<Block<Roster>>): Promise<Block<ReturnType<typeof tonightFrom>>> {
	const read = await roster;
	return read === 'unavailable' ? read : tonightFrom(read!);
}
