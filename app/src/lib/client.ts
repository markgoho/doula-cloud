/**
 * A Practice's Clients: the free-standing intake record (ADR-0017) that
 * predates any Engagement. This module holds the list/create/edit
 * orchestration for the Clients screens, decoupled from SvelteKit and
 * the DOM so it can be unit-tested directly -- mirrors invoice.ts.
 */

import type { Fetcher } from './fetcher.js';
import type { PortalAccessState, PortalInviteDelivery } from './portalInvite.js';

import type { ClientRecord, EngagementSummary } from './clientDetail.js';
import { RefusalError, refusalError } from './formErrors.js';
import { formatCalendarDay, formatPostpartum } from './dates.js';
import { ANY_DUE, dueWhen, isDueApplied, type ClientsDue } from './clientsDue.js';
import { readJson } from './readJson.js';

/** One row of the Clients list, Client-shaped: one row per Client, never
 * one per Client+Engagement pair (ADR-0017) -- mirrors the Go BFF's
 * client.ListItem (api/internal/client/list.go). */
export interface ClientListItem {
	clientId: string;
	name: string;
	email: string;
	hasWork: boolean;
	portalInviteStatus?: PortalAccessState;
	portalInviteDelivery?: PortalInviteDelivery;
	/** Whether this Client's address is suppressed right now (#785,
	 * ADR-0029) -- a bounce or a spam complaint that has not been lifted
	 * on **Blocked email addresses** (#744). A failed invite reads
	 * differently depending on it: while it is true, a re-invite is
	 * refused before Mailgun is asked, so the row must ask for the
	 * unblock instead. Absent on an older cached response, which reads as
	 * "not suppressed" -- the same wording that stood before #785. */
	emailSuppressed?: boolean;
	/** The kind ('birth', 'postpartum') of each of this Client's pending
	 * Engagement Requests -- empty/absent when she has none. Can hold both
	 * at once (ADR-0017: at most one pending Request per kind, not per
	 * Client). What the list row (#499) shows to surface a pending ask. */
	pendingRequestKinds?: string[];
	/** One line per open (non-`completed`) Engagement this Client holds --
	 * #264 (RA-G6). Empty/absent for a Client with none. Mirrors the Go
	 * BFF's client.ListItem.OpenEngagements. */
	openEngagements?: OpenEngagement[];
	/** What this Client owes in all (#2874): the sum, in cents, and the
	 * number of her open Invoices with no payment on its way, across every
	 * open Engagement. "Most owed first" orders by the sum. Both are 0 for a
	 * Client who owes nothing and absent for a contractor Doula, who is never
	 * told money. Mirrors the Go BFF's client.ListItem.OwedCents and
	 * OwedInvoiceCount. */
	owedCents?: number;
	owedInvoiceCount?: number;
	/** How many whole Practice days late the oldest of those Invoices is, 0
	 * when none is late; absent for a contractor Doula. "Most overdue first"
	 * orders by that Invoice's due instant. Mirrors the Go BFF's
	 * client.ListItem.OldestOverdueDays. */
	oldestOverdueDays?: number;
	/** Where her care stands, which the list is ordered by: one heading for
	 * each run of rows that share it. Mirrors the Go BFF's client.ListItem.CareGroup. */
	careGroup: CareGroup;
	/** The one thing most needing someone on her, absent when nothing does.
	 * `overdue` is money, so a contractor Doula is never given it. */
	attention?: Attention;
	/**
	 * The soonest Visit still to come, an instant; absent when none is booked.
	 */
	nextVisitAt?: string;
}

export type CareGroup = 'onCall' | 'dueLater' | 'ongoing' | 'notYet' | 'past';
export type Attention = 'gap' | 'no-doula' | 'reply' | 'request' | 'overdue' | 'unsigned';

/** One rollup line of ClientListItem.openEngagements -- mirrors the Go
 * BFF's client.OpenEngagement. Which of the money-shaped fields
 * (invoiceStatus/invoiceAmountCents, feeCents) are present is decided
 * server-side by the caller's role (ADR-0006/ADR-0008): this type does
 * not encode that gating itself, it only describes what a role that CAN
 * see a given field receives. */
export interface OpenEngagement {
	engagementId: string;
	/** 'birth' or 'postpartum' -- the words that name the line's link to
	 * its Engagement (#1511). */
	kind: string;
	engagementStatus: string;
	/**
	 * When the birth is due, as `YYYY-MM-DD`. Absent when none is on file.
	 */
	dueDate?: string;
	/** ADR-0015's birth outcome -- `live_birth`, `loss` or `unknown` -- and the
	 * day the pregnancy ended, `YYYY-MM-DD` (migration 00093). Each is absent
	 * until recorded; `unknown` may carry no date. Not money, so every role
	 * receives them. */
	birthOutcome?: string;
	pregnancyEndedOn?: string;
	/**
	 * Absent when no Contract has been created yet for this Engagement.
	 */
	contractStatus?: string;
	/** Each Doula on the Engagement, by surname (#2232). Absent when no
	 * Doula holds an open, granted attachment on it -- rendered as an
	 * explicit state (`NO_DOULA_YET_LABEL`). */
	doulaNames?: string[];
	doulaIds?: string[];
	/** Owner, Admin, or an employed Doula (ADR-0008's money row as
	 * amended by #282) -- absent for a contractor Doula, even one
	 * attached to this Engagement. */
	invoiceStatus?: string;
	invoiceAmountCents?: number;
	/** How many whole Practice days that Invoice is past its due day, and 0
	 * when it is not late (#2130): the count every Staff read of an Invoice
	 * carries (`Invoice.daysOverdue`, #2122), present wherever
	 * `invoiceStatus` is. */
	daysOverdue?: number;
	/** Whether a payment on that Invoice is on its way (#2225) -- a bank
	 * debit, for days -- present wherever `invoiceStatus` is. */
	paymentProcessing?: boolean;
	/** How much of that Invoice has gone back to the Client (#2849), present
	 * wherever `invoiceStatus` is. */
	refundedCents?: number;
	/** The reader's own agreed fee (ADR-0008) -- present only when she is
	 * a contractor Doula attached to this Engagement. */
	feeCents?: number;
}

/** One page of the Clients list -- the cursor-pagination envelope from
 * docs/api-design.md section 4, mirroring client.ListResponse (#446). */
export interface ClientListPage {
	items: ClientListItem[];
	nextCursor?: string;
	hasMore: boolean;
	/**
	 * How many Clients the narrowing matches in all (#2867), on the first page
	 * only; a page that lacks it says no total.
	 */
	clientCount?: number;
}

function clientsPath(practiceId: string): string {
	return `/api/practices/${practiceId}/clients`;
}

/** The two axes `loadClients` reads: the default filter, Clients in care
 * flips to everyone with `showAll` (ListHandler's `?all=true`, #499), and
 * `cursor` is undefined for the first page. Built by hand rather than with
 * a mutable `URLSearchParams` -- `svelte/prefer-svelte-reactivity` bans
 * that pattern. */
export interface LoadClientsOptions {
	cursor?: string;
	showAll?: boolean;
	/**
	 * Only the Clients she is attached to (ListHandler's `?mine=true`, #2624).
	 */
	showMine?: boolean;
	/**
	 * Only the Clients who owe money (ListHandler's `?owes=true`, #2724).
	 * The BFF refuses it to a contractor Doula.
	 */
	showOwing?: boolean;
	/**
	 * Only the Clients with an Engagement under way and no Contract
	 * (ListHandler's `?noContract=true`, #2724).
	 */
	showNoContract?: boolean;
	/**
	 * Only the Clients with an open Engagement this Staff member is attached
	 * to (ListHandler's `?doula=<staffId>`).
	 */
	doula?: string;
	/**
	 * Only the Clients with an open Engagement due in this month, `YYYY-MM`
	 * (ListHandler's `?due=`, #2871). The BFF refuses it beside `dueFrom`.
	 */
	due?: string;
	/**
	 * Only the Clients with an open Engagement due from this day, `YYYY-MM-DD`,
	 * through `dueTo`, both included (`?dueFrom=&dueTo=`, #2871).
	 */
	dueFrom?: string;
	dueTo?: string;
	/**
	 * Only the Clients whose name holds this text. Sent in a POST body
	 * (ListByNameHandler), never in the address (#1829).
	 */
	name?: string;
	/**
	 * The order the reader chose (ListHandler's `?order=`, #2869); empty is the
	 * list's own, soonest due first.
	 */
	order?: ClientOrder;
	/**
	 * Only the Clients with something waiting on someone (`?needs=true`).
	 */
	needs?: boolean;
	/**
	 * `past` for the Clients whose care has ended (`?care=past`), `nowork` for the
	 * ones with no Engagement and no Request (`?care=nowork`); empty for the ones
	 * in care or with a Request waiting.
	 */
	care?: '' | 'past' | 'nowork';
}

/**
 * The orders the Clients list is read in (#2869). The empty one is the
 * list's own; "owed" and "overdue" are not offered to a reader who sees no money.
 */
export type ClientOrder = '' | 'name' | 'name-desc' | 'owed' | 'overdue';

export const CLIENT_ORDER_OPTIONS: readonly { value: ClientOrder; label: string }[] = [
	{ value: '', label: 'Soonest due first' },
	{ value: 'name', label: 'Name, A to Z' },
	{ value: 'name-desc', label: 'Name, Z to A' },
	{ value: 'owed', label: 'Most owed first' },
	{ value: 'overdue', label: 'Most overdue first' }
];

/**
 * The order an address names: one the list offers, or the list's own.
 */
export function clientOrderFrom(value: string | null): ClientOrder {
	return CLIENT_ORDER_OPTIONS.find((option) => option.value === value)?.value ?? '';
}

function clientsQuery({ cursor, showAll, showMine, showOwing, showNoContract, doula, due, dueFrom, dueTo, order, needs, care }: LoadClientsOptions): string {
	const parts: string[] = [];
	if (showAll) parts.push('all=true');
	if (needs) parts.push('needs=true');
	if (care) parts.push(`care=${care}`);
	if (showMine) parts.push('mine=true');
	if (showOwing) parts.push('owes=true');
	if (showNoContract) parts.push('noContract=true');
	if (doula) parts.push(`doula=${encodeURIComponent(doula)}`);
	if (due) parts.push(`due=${due}`);
	else if (dueFrom && dueTo) parts.push(`dueFrom=${dueFrom}`, `dueTo=${dueTo}`);
	if (order) parts.push(`order=${order}`);
	if (cursor) parts.push(`cursor=${encodeURIComponent(cursor)}`);
	return parts.length > 0 ? `?${parts.join('&')}` : '';
}

/** Loads one page of a Practice's Clients, Client-shaped -- ListHandler's
 * default filter, Clients in care (ADR-0017), narrowed further for a
 * contractor Doula server-side. A name filter makes it a POST with every
 * filter in the body (#1829): a Client's name is in no URL, so in no log. Throws with the response body text on a
 * non-2xx response, mirroring loadBalance's error-surfacing convention. */
export async function loadClients(
	fetcher: Fetcher,
	practiceId: string,
	options: LoadClientsOptions = {}
): Promise<ClientListPage> {
	const response = options.name
		? await fetcher(`${clientsPath(practiceId)}/list`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name: options.name,
					all: options.showAll ?? false,
					mine: options.showMine ?? false,
					owes: options.showOwing ?? false,
					noContract: options.showNoContract ?? false,
					doula: options.doula ?? '',
					due: options.due ?? '',
					dueFrom: options.dueFrom ?? '',
					dueTo: options.dueTo ?? '',
					order: options.order ?? '',
					needs: options.needs ?? false,
					care: options.care ?? '',
					cursor: options.cursor ?? ''
				})
			})
		: await fetcher(`${clientsPath(practiceId)}${clientsQuery(options)}`);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readJson(response);
}

/*
 * Whether the Practice holds any Client record at all -- the test the
 * Clients list's header link decides from (#1609, ADR-0017's amendment
 * of 2026-10-02). The overview's empty state reads `loadClientCount`'s
 * `records` instead (#2095), which answers it without a page of rows.
 *
 * `?all=true` matters, and it is not a detail: `client.ListHandler`
 * defaults to Clients who have work -- an Engagement, or a pending
 * Engagement Request -- so a Practice whose first Client has not been
 * engaged yet reads as having none. A Client with no work and an erased
 * Client are records, and `all=true` returns both.
 *
 * Now that #446 has the endpoint cursor-paginated, one page (at most 30
 * rows) answers the question -- items.length > 0 -- without ever needing
 * hasMore or a second request. Throws as `loadClients` does; each caller
 * chooses what a failed read means for it.
 */
export async function hasAnyClient(fetcher: Fetcher, practiceId: string): Promise<boolean> {
	const first = await loadClients(fetcher, practiceId, { showAll: true });
	return first.items.length > 0;
}

/**
 * How many Client records the reader can be shown -- `client.CountHandler`,
 * one row from the BFF (#2095). A contractor Doula is told only about the
 * Clients she is attached to, as the list tells her. Throws as
 * `loadClients` does.
 */
export interface ClientCount {
	records: number;
}

export async function loadClientCount(fetcher: Fetcher, practiceId: string): Promise<ClientCount> {
	const response = await fetcher(`${clientsPath(practiceId)}/count`);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readJson(response);
}

/**
 * How many Clients each Doula holds a live attachment on -- `client.
 * DoulaCountsHandler`, one read for the Doula filter's "(no Clients)" marks and
 * the "Only my Clients" switch. A Doula with none is absent from `doulas`.
 * Throws as `loadClients` does.
 */
export interface DoulaCounts {
	mine: number;
	doulas: Record<string, number>;
}

export async function loadDoulaCounts(fetcher: Fetcher, practiceId: string): Promise<DoulaCounts> {
	const response = await fetcher(`${clientsPath(practiceId)}/doula-counts`);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readJson(response);
}

const ORDER_WORDS: Record<ClientOrder, string> = {
	'': 'soonest due first, then most recently ended',
	name: 'by name, A to Z',
	'name-desc': 'by name, Z to A',
	owed: 'most owed first',
	overdue: 'most overdue first'
};
/**
 * The words for an order the list was asked for by name, or none for a name
 * it does not offer and for its own order.
 */
export function clientOrderPhrase(name: string): string | undefined {
	const isOffered = name !== '' && CLIENT_ORDER_OPTIONS.some((option) => option.value === name);
	return isOffered ? ORDER_WORDS[name as ClientOrder] : undefined;
}
const CLEAR_FILTERS = 'Clear the filters to widen the list.';
/**
 * The default list holds a Client with any Engagement, in any status, so current
 * or past care, or a pending Request (ADR-0017); its count line does not name
 * that group. This is the switch's word for the rest: the Clients who match neither.
 */
export const NO_CARE_YET = 'anyone not yet in care';
const WIDEN_TO_NO_CARE = `Turn on "Also show ${NO_CARE_YET}" to look among them.`;
/**
 * Stands where a Doula's name would, when the address names one the Practice
 * does not hold.
 */
export const UNKNOWN_DOULA = 'That Doula is not in this Practice.';

/**
 * The Clients list's result, as its filter bar's status line (#2068): read
 * out when "Also show Clients with no care or request yet" changes what the list holds. The same shape as
 * the Schedule's `scheduleResultSummary`. A list that holds Clients also says how it is ordered:
 * the BFF puts births not yet ended first, soonest due, then the most recent.
 */
export function clientsResultSummary(
	count: number,
	hasMore: boolean,
	isShowingEveryone: boolean,
	isShowingMine = false,
	isShowingOwing = false,
	isShowingNoContract = false,
	{ doulaName = '', name = '', order = '', due = ANY_DUE }: { doulaName?: string; name?: string; order?: ClientOrder; due?: ClientsDue } = {},
	total?: number
): string {
	const narrowing = { isShowingEveryone, isShowingMine, isShowingOwing, isShowingNoContract, doulaName, name, due };
	// Mine, owing, no Contract, a Doula and a due date each imply an Engagement, so the switch
	// for the rest changes nothing beside them.
	const isImplyingCare = isShowingMine || isShowingOwing || isShowingNoContract || doulaName !== '' || isDueApplied(due);
	if (count === 0) {
		if (isShowingMine || isShowingOwing || isShowingNoContract || doulaName || name || isDueApplied(due)) {
			const isOnlyAmongCare = name !== '' && !isShowingEveryone && !isImplyingCare;
			return `${noClientsMessage(narrowing)} ${isOnlyAmongCare ? WIDEN_TO_NO_CARE : CLEAR_FILTERS}`;
		}
		return isShowingEveryone ? 'No Clients.' : 'No Clients in care yet.';
	}
	// While more exist the line says how many there are in all (#2867); a page
	// that carried no total says none.
	const inAll = hasMore && total !== undefined ? Math.max(total, count) : undefined;
	const isPlural = (inAll ?? count) !== 1;
	const noun = `${isShowingNoContract ? 'active ' : ''}Client${isPlural ? 's' : ''}`;
	const all = inAll === undefined ? '' : `${inAll} `;
	let clients = all ? `${count} of ${all}${noun}` : `${count} ${noun}`;
	if (doulaName) {
		clients = hasMore ? `${count} of ${doulaName}'s ${all}${noun}` : `${doulaName}'s ${count} ${noun}`;
	} else if (isShowingMine) clients = `${count} of your ${all}${noun}`;
	const named = name ? ` named "${name}"` : '';
	const dueWords = isDueApplied(due) ? ` due ${dueWhen(due)}` : '';
	let traits = '';
	if (isShowingOwing) {
		traits = ` ${isPlural ? 'who owe' : 'who owes'} money${isShowingNoContract ? ` and ${isPlural ? 'have' : 'has'} no Contract` : ''}`;
	} else if (isShowingNoContract) {
		traits = ' with no Contract';
	}
	// Mine, owing, no Contract and a Doula each imply an Engagement, so the switch for the rest
	// changes nothing beside them and the line has nothing to say about it. The default list
	// does not name its group; the list with the switch on says what it adds.
	const included = isShowingEveryone && !isImplyingCare ? `, including ${NO_CARE_YET}` : '';
	return `${hasMore ? 'Showing the first' : 'Showing'} ${clients}${named}${dueWords}${traits}${included}, ${ORDER_WORDS[order]}.`;
}

/*
 * What a narrowed list that holds nobody was looking for, in the words the
 * count line uses for the same narrowing: "None of Priya Raman's Clients owe
 * money." The route's empty state reads the same sentence.
 */
function noClientsMessage(narrowing: {
	isShowingEveryone: boolean;
	isShowingMine: boolean;
	isShowingOwing: boolean;
	isShowingNoContract: boolean;
	doulaName: string;
	name: string;
	due: ClientsDue;
}): string {
	const { isShowingEveryone, isShowingMine, isShowingOwing, isShowingNoContract, doulaName, name, due } = narrowing;
	const active = isShowingNoContract ? 'active ' : '';
	const named = name ? ` named "${name}"` : '';
	const hasTraits = isShowingOwing || isShowingNoContract || isDueApplied(due);
	const traits = (isOne: boolean) =>
		[
			isShowingOwing && (isOne ? 'owes money' : 'owe money'),
			isShowingNoContract && (isOne ? 'is missing a Contract' : 'are missing a Contract'),
			isDueApplied(due) && `${isOne ? 'is' : 'are'} due ${dueWhen(due)}`
		]
			.filter(Boolean)
			.join(' and ');
	let whose = '';
	if (doulaName && isShowingMine) whose = `your ${active}Clients with ${doulaName}`;
	else if (doulaName) whose = `${doulaName}'s ${active}Clients`;
	else if (isShowingMine) whose = `your ${active}Clients`;
	if (!whose) {
		if (hasTraits) return `No ${active}Client${named} ${traits(true)}.`;
		return isShowingEveryone ? `No Client is named "${name}".` : `None of the Clients in care is named "${name}".`;
	}
	if (hasTraits) return `None of ${whose}${named} ${traits(false)}.`;
	if (name) return `None of ${whose} is named "${name}".`;
	if (doulaName && isShowingMine) return `You have no Clients with ${doulaName}.`;
	if (doulaName) return `${doulaName} has no Clients.`;
	return 'You are not the Doula for any Client yet.';
}

/** One Client ADR-0017's match query turned up against a create or an
 * edit's values -- her record, the instant it was added, and her
 * Engagement history, unrestricted inside the Practice -- mirrors the Go
 * BFF's client.Match. `createdAt` is half of what tells two Clients with
 * one name apart (#2143, `matchHistory` in `clientMatch.ts`). Declared
 * before `ClientCreateFields`/`ClientEditFields` since both result types
 * below reference it. */
export interface ClientMatch extends ClientRecord {
	createdAt: string;
	engagements: EngagementSummary[];
}

/** One Match the edit path's collision predicate turned up (ADR-0017's
 * amendment, #814) -- mirrors the Go BFF's client.CollisionMatch.
 * `wouldSurvive` says which side a "This is her" answer on this match
 * would keep -- `true` means this match survives and the record being
 * edited is absorbed into it, `false` means the reverse. It is
 * meaningless (and false) on a `substitution: true` conflict, which
 * offers no merge.
 * Direction is decided server-side, never assumed from which record is
 * open for editing. */
export interface CollisionMatch extends ClientMatch {
	wouldSurvive: boolean;
	/** Every Doula who held any of the match's care, the latest care's
	 * first; absent for a contractor Doula, who may not search Clients. */
	careDoulaNames?: string[];
}

/** The fields intake collects -- every structural column but `id`, which
 * the endpoint mints, plus the Practice-defined layer. Widened on #466:
 * intake used to ask six of ADR-0017's twelve columns and never reached
 * the address or a Practice's own fields, so a record created through it
 * could hold facts a record created any other way could not. The
 * sequence now asks for all of them, and `CreateRequest` embeds
 * `client.Record` whole, so the wire shape was never the constraint.
 *
 * `fieldValues` stays optional: `normalizeAndValidate` defaults an
 * omitted one to `{}` server-side, so leaving it off is the correct
 * empty rather than a wipe. */
export interface ClientCreateFields {
	givenName: string;
	familyName: string;
	preferredName: string;
	email: string;
	phone: string;
	addressLine1?: string;
	addressLine2?: string;
	addressLocality?: string;
	addressRegion?: string;
	addressPostalCode?: string;
	dateOfBirth: string;
	fieldValues?: unknown;
}

/** The outcome of a create attempt: either it went through, or the match
 * query refused it and named who it matched -- the same discriminated
 * union `editClient` returns, and for the same reason: a conflict is an
 * expected outcome intake has a real next step for (the save-time
 * prompt), not a failure. */
export type CreateClientResult =
	| { conflict: false; record: ClientRecord }
	| { conflict: true; matches: ClientMatch[] };

/** Saves a free-standing Client: no Engagement, no Credit spent
 * (api/internal/client/create.go). `shouldOverride`, when true, is
 * ADR-0017's "No, a different person" -- send it only after the caller
 * has shown the reader the match a prior call returned and she chose to
 * proceed anyway. A 409 decodes into `{ conflict: true, matches }` rather
 * than throwing, mirroring `editClient`. Any other non-2xx response
 * throws with the response body text. */
export async function createClient(
	fetcher: Fetcher,
	practiceId: string,
	fields: ClientCreateFields,
	shouldOverride: boolean,
	consultationRequestId?: string
): Promise<CreateClientResult> {
	const response = await fetcher(clientsPath(practiceId), {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			...fields,
			override: shouldOverride,
			...(consultationRequestId && { consultationRequestId })
		})
	});
	if (response.status === 409) {
		const body: { matches: ClientMatch[] } = await readJson(response);
		return { conflict: true, matches: body.matches };
	}
	if (!response.ok) {
		throw await refusalError(response);
	}
	return { conflict: false, record: await readJson(response) };
}

/** What the search that fronts intake (#498, ADR-0017) collects -- the
 * same four keys `client.SearchHandler` reads from the request body
 * (`client.SearchRequest`). `name` matches given, family and
 * preferred name alike, so this is a single free-text field rather than the
 * split `givenName`/`familyName` intake collects. */
export interface ClientSearchFields {
	name: string;
	dateOfBirth: string;
	email: string;
	phone: string;
}

/** The care a search result says she last had -- mirrors client.LatestCare
 * (#2754): the open one if she has any, otherwise the newest finished one. */
export interface ClientLatestCare {
	kind: string;
	state: string;
	endedAt?: string;
	doulaNames: string[];
}

/** One search result -- mirrors client.SearchMatch (#2754). `matched` names
 * each box that matched in full; `partialName` is set when only some Name
 * words were found; `matchedLegalName` when the Name matched on the given
 * and family name alone; `erasedAt` for an erased Client, who stays a
 * result. */
export interface ClientSearchMatch extends Pick<ClientMatch, 'id' | 'givenName' | 'familyName' | 'preferredName' | 'createdAt' | 'engagements'> {
	matched: ('name' | 'dateOfBirth' | 'email' | 'phone')[];
	partialName?: boolean;
	matchedLegalName?: boolean;
	latestCare?: ClientLatestCare;
	careDoulaNames?: string[];
	waitingRequestKinds?: string[];
	erasedAt?: string;
}

/** The search's body -- mirrors client.SearchResponse: the best 20 and how
 * many more matched. */
export interface ClientSearchResult {
	matches: ClientSearchMatch[];
	moreCount: number;
}

/** Runs the search that fronts intake -- the only door to it (ADR-0017).
 * A POST with the fields in its body, though it writes nothing (#1829): a
 * query string is part of the URL, and every request log the call passes
 * through -- the Hosting rewrite, Cloud Run -- records the URL, so a
 * Client's name, date of birth, email and phone would be written there.
 * A blank field is sent blank; the server ignores it. Throws with the
 * response body text on a non-2xx response -- including a contractor
 * Doula's 403, which `SearchHandler` returns with a readable reason
 * rather than a bare status. */
export async function searchClients(
	fetcher: Fetcher,
	practiceId: string,
	fields: ClientSearchFields
): Promise<ClientSearchResult> {
	const response = await fetcher(`${clientsPath(practiceId)}/search`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(fields)
	});
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readJson(response);
}

/** The full structural core an edit submits -- every column but `id`,
 * which the endpoint takes from the path rather than the body. Includes
 * `fieldValues` so a save round-trips her Practice-defined values
 * unchanged rather than wiping them (see ClientRecord.fieldValues). */
export type ClientEditFields = Omit<ClientRecord, 'id'>;

export function blankClientFields(): ClientEditFields {
	return {
		givenName: '',
		familyName: '',
		preferredName: '',
		email: '',
		phone: '',
		addressLine1: '',
		addressLine2: '',
		addressLocality: '',
		addressRegion: '',
		addressPostalCode: '',
		dateOfBirth: '',
		fieldValues: {}
	};
}

/** The outcome of a save attempt: either it went through, or the edit
 * path's two gates (ADR-0017's amendment, #814) refused it. A
 * discriminated union rather than a thrown error, because a conflict is
 * an expected outcome this screen has a real next step for, not a
 * failure. `substitution` true is gate one -- a name column changed and
 * the result exactly matches another Client on file; the one next step
 * is the existing override. `substitution` false is gate two -- a
 * possible duplicate, asked rather than blocked, where "This is her" is
 * always available -- #813 (ADR-0040) made two records that both carry
 * history mergeable, so there is no longer a `mergeOffered` flag saying
 * whether the question may be asked at all. */
export type EditClientResult =
	| { conflict: false; record: ClientRecord }
	| { conflict: true; matches: CollisionMatch[]; substitution: boolean };

function clientPath(practiceId: string, clientId: string): string {
	return `${clientsPath(practiceId)}/${clientId}`;
}

/** Saves an edit to an existing Client -- a full-object PUT
 * (api/internal/client/edit.go). `shouldOverride`, when true, is
 * ADR-0017's single deliberate "No, a different person" act: send it
 * only after the caller has shown the reader the match a prior call
 * returned and she chose to proceed anyway. A 409 decodes into
 * `{ conflict: true, matches, substitution }` rather than
 * throwing -- the caller's expected path, not an exceptional one. Any
 * other non-2xx response throws with the response body text, so a
 * refusal that is not a match conflict (a validation failure, a
 * permission refusal, a dropped connection) is never a silent failure. */
export async function editClient(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	fields: ClientEditFields,
	shouldOverride: boolean
): Promise<EditClientResult> {
	const response = await fetcher(clientPath(practiceId, clientId), {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ...fields, override: shouldOverride })
	});
	if (response.status === 409) {
		const body: { matches?: CollisionMatch[]; substitution: boolean; message?: string } =
			await readJson(response);
		// edit.go also answers 409 for an erased or a merged record, with a
		// message and no matches (#1610): a refusal, not either gate.
		if (!Array.isArray(body.matches)) {
			throw new RefusalError(body.message ?? 'The Client record could not be saved.');
		}
		return {
			conflict: true,
			matches: body.matches,
			substitution: body.substitution
		};
	}
	if (!response.ok) {
		throw await refusalError(response);
	}
	return { conflict: false, record: await readJson(response) };
}

/** Answers gate two's "This is her": absorbs the record open for editing
 * into `otherClientId` or the reverse, whichever `CollisionMatch.wouldSurvive`
 * said would happen (api/internal/client/merge.go). `fields` is what was
 * typed for the record at `clientId` -- not yet saved, since gate two fired
 * before the plain edit could write it -- and rides through as the merge's
 * own contribution on that side. Returns the survivor's full record: its
 * `id` may be either `clientId` or `otherClientId`, so a caller reads it
 * rather than assuming which side won. Throws with the response body text
 * on a non-2xx response -- there is no structured conflict shape to decode
 * here, unlike `editClient`'s 409 (docs/api-design.md section 7's plain
 * error envelope only). */
export async function mergeClient(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	fields: ClientEditFields,
	otherClientId: string
): Promise<ClientRecord> {
	const response = await fetcher(`${clientPath(practiceId, clientId)}/merge`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ...fields, otherClientId })
	});
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readJson(response);
}

export interface DueParts {
	lead: string;
	day: string;
	postpartum: string;
	bornOn: string;
}

export function dueParts(
	line: Pick<OpenEngagement, 'dueDate' | 'pregnancyEndedOn' | 'birthOutcome'>,
	timeZone: string,
	formatDay: (day: string) => string = formatCalendarDay
): DueParts {
	if (line.pregnancyEndedOn) {
		const day = formatDay(line.pregnancyEndedOn);
		if (line.birthOutcome === 'live_birth') {
			return { lead: '', day, postpartum: formatPostpartum(line.pregnancyEndedOn, timeZone), bornOn: line.pregnancyEndedOn };
		}
		return { lead: 'Ended', day, postpartum: '', bornOn: '' };
	}
	return line.dueDate
		? { lead: 'Due', day: formatDay(line.dueDate), postpartum: '', bornOn: '' }
		: { lead: '', day: '', postpartum: '', bornOn: '' };
}
