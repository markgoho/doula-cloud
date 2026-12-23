/**
 * An Offer of one Engagement's work (ADR-0008, #317): an Owner or Admin
 * offers it to an existing Doula or to an email address, and the person
 * offered accepts or declines. Decoupled from SvelteKit and the DOM so it
 * can be unit-tested directly -- mirrors invoice.ts and contract.ts.
 *
 * The four decidable facts (Client first initial, general area, exact due
 * date, fee) plus free-text terms are the whole of what an Offer carries.
 * They are a copy taken at send time, never a live view of the Engagement,
 * which is what lets the same record be read by someone who has no
 * account yet.
 */

import type { Fetcher } from './fetcher.js';

import { readRoute, routePath, routeRequest, type JsonRoute } from './bffRoute.js';
import type {
	BffRoutes,
	OfferDecisionResponse,
	OfferPreAccountOffer,
	OfferState as BffOfferState,
	OfferSummary
} from './bff.generated.js';
import { RefusalError, refusalError } from './formErrors.js';
import { formatCalendarDay, formatCalendarMonth, formatInstantWithClock } from './dates.js';
import { formatMoney } from './money.js';

export type Offer = OfferSummary;

/** The six states an Offer's lifecycle passes through -- the offer_state
 * enum (00030), mirrored so a typo is a type error. */
export type OfferState = BffOfferState;

/** What the pre-account read serves: the same decidable facts, and
 * nothing that would name the Client, the Practice, or the Engagement. */
export type PreAccountOffer = OfferPreAccountOffer;

/** The body of a make-an-offer request. Exactly one of staffId and email
 * is set. Employment type is never sent: it is read off her Membership
 * for a staffId target, and an emailed Invitation always joins her as a
 * contractor, which is why that path always carries a fee. */
export interface NewOffer {
	staffId?: string;
	email?: string;
	amountCents?: number;
	terms?: string;
	clientFirstInitial: string;
	clientArea: string;
	dueDate: string;
}

/** Which Badge variant each state wears -- kept beside the labels so the
 * two never drift, and so neither screen owns a copy of the other's. */
export const offerStateVariants: Record<OfferState, 'accent' | 'success' | 'error' | 'neutral'> = {
	offered: 'accent',
	accepted: 'success',
	declined: 'neutral',
	withdrawn: 'neutral',
	superseded: 'neutral',
	expired: 'neutral'
};

/** Human-readable labels for each state, so a list reads as a story
 * rather than as enum values. */
export const offerStateLabels: Record<OfferState, string> = {
	offered: 'Awaiting a decision',
	accepted: 'Accepted',
	declined: 'Declined',
	withdrawn: 'Withdrawn',
	superseded: 'Taken by someone else',
	expired: 'Expired'
};

const ENGAGEMENT_OFFERS = 'GET /api/practices/{practiceId}/engagements/{engagementId}/offers' as const;
const INBOX = 'GET /api/practices/{practiceId}/offers' as const;
const CREATE = 'POST /api/practices/{practiceId}/engagements/{engagementId}/offers' as const;
const ACCEPT = 'POST /api/practices/{practiceId}/offers/{offerId}/accept' as const;
const DECLINE = 'POST /api/practices/{practiceId}/offers/{offerId}/decline' as const;
const WITHDRAW = 'POST /api/practices/{practiceId}/offers/{offerId}/withdraw' as const;
const PRE_ACCOUNT = 'POST /api/offers/{offerId}/lookup' as const;
const PRE_ACCOUNT_DECLINE = 'POST /api/offers/{offerId}/decline' as const;

async function readOrThrow<R extends JsonRoute>(route: R, response: Response): Promise<BffRoutes[R]> {
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(route, response);
}

/** Loads every Offer made on one Engagement, newest first -- the
 * make-an-offer screen's own list of who has been asked and what each of
 * them said. Owner and Admin only. Only the first page: the BFF paginates
 * for the reason docs/api-design.md gives, not because a fan-out ever
 * reaches a second page (see invoice.ts's loadInvoices). */
export async function loadEngagementOffers(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<Offer[]> {
	const body = await readOrThrow(
		ENGAGEMENT_OFFERS,
		await fetcher(routePath(ENGAGEMENT_OFFERS, { practiceId, engagementId }))
	);
	return body.items;
}

/**
 * Loads the caller's own Offers, open and past -- her inbox. First page
 * only, same as loadEngagementOffers.
 */
export async function loadInbox(fetcher: Fetcher, practiceId: string): Promise<Offer[]> {
	const body = await readOrThrow(INBOX, await fetcher(routePath(INBOX, { practiceId })));
	return body.items;
}

/** Makes an Offer. Throws with the response body text on refusal -- a
 * missing fee for a contractor, an address that already holds a
 * membership, a target who is not a Doula. */
export async function createOffer(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	offer: NewOffer
): Promise<{ offerId: string; expiresAt: string }> {
	const response = await fetcher(
		...routeRequest(CREATE, { practiceId, engagementId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(offer)
		})
	);
	return readOrThrow(CREATE, response);
}

/** What answering an Offer did. An accept also names the Engagement and
 * its Client, whom her new Attachment lets her read (#2268). */
export type OfferDecision = OfferDecisionResponse;

/** What the screen says an answer to an Offer did (#2268), with the
 * link to the work when it is now hers. */
export interface DecisionOutcome {
	message: string;
	link?: { href: string; label: string };
}

/** The words for what an answer did (#2268), as facts (the brief's Voice
 * rule 10, #3749). A decline mails nobody (GLOSSARY.md's Offer entry), so
 * the line says the Practice can see it, never that it was told. */
export function decisionOutcome(
	decision: OfferDecision,
	practiceName: string,
	engagementHref: (engagementId: string) => string
): DecisionOutcome {
	if (decision.state === 'accepted' && decision.engagementId && decision.clientName) {
		const work = decision.engagementKind === 'postpartum' ? 'postpartum care' : 'birth';
		const name = `${decision.clientName}'s ${work}`;
		return {
			message: `Offer accepted, ${name}`,
			link: { href: engagementHref(decision.engagementId), label: `Open ${name}` }
		};
	}
	if (decision.state === 'accepted') {
		return { message: 'Offer accepted' };
	}
	return { message: `Offer declined, visible to ${practiceName}` };
}

/**
 * The most a decline's reason may hold: `offer.MaxDeclineReasonRunes`.
 */
export const DECLINE_REASON_MAX = 500;

/**
 * Why `reason` cannot be sent with a decline, or `''`. Counted in code points, as the BFF counts it.
 */
export function declineReasonError(reason: string): string {
	return [...reason.trim()].length > DECLINE_REASON_MAX ? `Use ${DECLINE_REASON_MAX} characters or fewer for the reason` : '';
}

/**
 * How a screen answers an Offer. A decline may carry a reason (#3328).
 */
export type DecideOffer = (offerId: string, action: 'accept' | 'decline', reason?: string) => Promise<OfferDecision>;

/** Decides one of the caller's own Offers: 'accept' or 'decline'.
 * Accepting is what mints her attachment to the Engagement. */
export async function decideOffer(
	fetcher: Fetcher,
	practiceId: string,
	offerId: string,
	action: 'accept' | 'decline',
	reason?: string
): Promise<OfferDecision> {
	const route = action === 'accept' ? ACCEPT : DECLINE;
	const init = reason === undefined ? undefined : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) };
	return readOrThrow(route, await fetcher(...routeRequest(route, { practiceId, offerId }, init)));
}

/** Takes an Offer back. The Practice's answer to a fact that moved: an
 * Offer is never edited after it is sent, so this is half of
 * withdraw-and-re-offer. */
export async function withdrawOffer(
	fetcher: Fetcher,
	practiceId: string,
	offerId: string
): Promise<{ offerId: string; state: OfferState }> {
	return readOrThrow(WITHDRAW, await fetcher(...routeRequest(WITHDRAW, { practiceId, offerId })));
}

/** Reads an Offer with the emailed link's token and the six-digit code,
 * before the reader has any account. Uses a bare fetcher with no session:
 * the two credentials are the whole of the authentication. */
export async function loadPreAccountOffer(
	fetcher: Fetcher,
	offerId: string,
	token: string,
	code: string
): Promise<PreAccountOffer> {
	const response = await fetcher(
		...routeRequest(PRE_ACCOUNT, { offerId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ token, code })
		})
	);
	return readOrThrow(PRE_ACCOUNT, response);
}

/**
 * The refusals of the two pre-account calls that no retry can change: no
 * such Offer, one already answered, withdrawn or expired, and one whose
 * code guesses are spent, which a new link replaces.
 */
const OFFER_OVER_CODES: ReadonlySet<string | undefined> = new Set(['NOT_FOUND', 'CONFLICT', 'OFFER_CODE_EXHAUSTED']);

/**
 * Whether a pre-account call failed because the emailed link has no
 * further use, rather than for a wrong code or a failure of ours.
 */
export function isOfferOver(cause: unknown): boolean {
	return cause instanceof RefusalError && OFFER_OVER_CODES.has(cause.code);
}

/** Declines an Offer with the same two credentials, without joining the
 * Practice first. Accepting cannot work this way -- an attachment needs a
 * person -- but saying no must not require joining. */
export async function declinePreAccountOffer(
	fetcher: Fetcher,
	offerId: string,
	token: string,
	code: string,
	reason?: string
): Promise<{ offerId: string; state: OfferState }> {
	const response = await fetcher(
		...routeRequest(PRE_ACCOUNT_DECLINE, { offerId }, {
			headers: { 'Content-Type': 'application/json', 'X-Confirmed': 'true' },
			body: JSON.stringify({ token, code, reason })
		})
	);
	return readOrThrow(PRE_ACCOUNT_DECLINE, response);
}

/** Formats an Offer's fee for display, or says so when there isn't one --
 * an employee's Offer settles her claim on the work, not her price for
 * it. The BFF omits the field entirely rather than sending a null (the
 * repo's own convention, see invoice.ts's paidAt), so undefined is the
 * only absent case to handle. */
export function formatFee(amountCents: number | undefined): string {
	if (amountCents === undefined) {
		return 'No fee for this work';
	}
	return formatMoney(amountCents, 'USD');
}

interface ClientFields {
	clientFirstInitial: string;
	clientArea: string;
	dueDate: string;
}

/**
 * An open Offer's Client rows, leaving out each one the BFF sends empty:
 * all three are once her Client is erased (ADR-0027, #2385).
 */
export function clientFactRows(offer: ClientFields): { label: string; value: string }[] {
	return [
		{ label: 'Client', value: offer.clientFirstInitial },
		{ label: 'Area', value: offer.clientArea },
		{ label: 'Due date', value: offer.dueDate && formatCalendarDay(offer.dueDate) }
	].filter((row) => row.value !== '');
}

/**
 * Tells one open Offer's Accept and Decline from another's: where and
 * when, and always the minute it was sent, so two fee-less Offers from
 * erased Clients still read apart (#2389).
 */
export function decideDescription(offer: ClientFields & { offeredAt: string }, timeZone: string): string {
	const due = offer.dueDate && `due ${formatCalendarDay(offer.dueDate)}`;
	const sent = `sent ${formatInstantWithClock(offer.offeredAt, timeZone)}`;
	const description = [offer.clientArea, due, sent].filter(Boolean).join(', ');
	return description.charAt(0).toUpperCase() + description.slice(1);
}

/**
 * The link from an accepted Offer to its Engagement (#2269). The card
 * names no Client, so the due month tells two jobs apart, in the words
 * of the persona consults on #2269.
 */
export function engagementLinkLabel(offer: { dueMonth?: string }): string {
	return offer.dueMonth ? `Open the birth due ${formatCalendarMonth(offer.dueMonth)}` : 'Open this work';
}

/**
 * Reports whether an Offer is still open and so still decidable. It reads
 * the server's answer and derives nothing: every read serves `state` as
 * the Offer is at the moment it was read (the API's offer_state_at), so an
 * Offer past its `expiresAt` already arrives as `'expired'`. Comparing
 * `expiresAt` with this device's clock here would be a second definition,
 * on a clock the server does not share.
 */
export function isOpen(offer: { state: OfferState }): boolean {
	return offer.state === 'offered';
}

/**
 * The Offer a Doula picker marks `staffId` with (#3328): one still open, or
 * else the latest one declined. Matched by id, since two Doulas can share a name.
 */
export function heldOffer(offers: readonly Offer[], staffId: string): Offer | undefined {
	const theirs = offers
		.filter((offer) => offer.targetStaffId === staffId)
		.toSorted((a, b) => b.offeredAt.localeCompare(a.offeredAt));
	return theirs.find((offer) => isOpen(offer)) ?? theirs.find((offer) => offer.state === 'declined');
}
