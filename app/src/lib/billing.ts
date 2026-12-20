/**
 * A Practice's billing credit balance and ledger history (#75). The
 * balance is never stored -- it is derived server-side by summing
 * credit_ledger rows (api/internal/billing/balance.go) -- so this module
 * only loads the read-only view; there is no save/mutate path here.
 */

import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readJson } from './readJson.js';

export interface LedgerEntry {
	origin: string;
	quantity: number;
	createdAt: string;
	/** The care a spent Credit went to and its Client's name (#3651). Both are
	 * absent for any other row, and for a Client who has been erased. */
	engagementId?: string;
	clientName?: string;
}

/** One page of the ledger -- the cursor-pagination envelope from
 * docs/api-design.md section 4, mirroring billing.LedgerPage (#446). */
export interface LedgerPage {
	items: LedgerEntry[];
	nextCursor?: string;
	hasMore: boolean;
}

/** What one Credit costs at checkout today, mirroring billing.CreditPrice
 * (#285, #1834): an integer minor unit plus an ISO 4217 currency code,
 * the price the version of the Terms in force states -- the same reading
 * checkout makes, so the screen and the charge cannot disagree. Never a
 * float and never a pre-formatted string. */
export interface CreditPrice {
	unitAmountCents: number;
	currency: string;
}

/** A new price of a Credit that has been announced and has not started,
 * mirroring billing.ComingCreditPrice (#1834): the price, and the date
 * (YYYY-MM-DD) of the version of the Terms it starts with. */
export interface ComingCreditPrice extends CreditPrice {
	effective: string;
}

export interface Balance {
	balance: number;
	ledger: LedgerPage;
	price: CreditPrice;
	/**
	Present only while a new price is announced and has not started.
	*/
	comingPrice?: ComingCreditPrice;
}

/** What each `credit_ledger` origin is called on the Billing screen.
 *
 * A founding grant and a signup bonus are two different things (#439, and
 * #449 gave them two enum values so the pilot terms can say "one-time"
 * about one and not the other), so the screen has to tell them apart
 * rather than printing whichever enum value arrived. It also stops
 * printing the enum at all: `signup_bonus` is an engineering word on a
 * screen a doula reads, which ADR-0022 already refused for "System".
 */
const ORIGIN_LABELS: Record<string, string> = {
	signup_bonus: 'Welcome credits',
	founding_grant: 'Founding member credits',
	purchase: 'Purchase',
	consumption: 'Care started',
	refund: 'Refund',
	forfeit: 'Forfeited'
};

/** The label for a ledger row's origin. An origin with no label falls back
 * to the raw value: a new enum value should read oddly on the screen, not
 * leave the row blank. */
export function originLabel(origin: string): string {
	return ORIGIN_LABELS[origin] ?? origin;
}

/** A ledger row's title: its origin, then the Client whose care a spent
 * Credit went to, "Care started, Nora Achebe" (#3651). */
export function ledgerTitle(entry: LedgerEntry): string {
	const label = originLabel(entry.origin);
	return entry.clientName ? `${label}, ${entry.clientName}` : label;
}

/** Where a ledger row's title goes: the piece of care its Credit was spent
 * on, or nothing for a row that names none. */
export function ledgerHref(practiceId: string, entry: LedgerEntry): string | undefined {
	return entry.engagementId ? `/practices/${practiceId}/engagements/${entry.engagementId}` : undefined;
}

/** Whether the balance is the signup bonus and nothing else (#1612).
 *
 * Only a lot adds Credits, and a lot is a positive row: the
 * `credit_ledger_lot_or_draw` CHECK (00089) keeps `signup_bonus`,
 * `founding_grant` and `purchase` positive and every draw (`consumption`,
 * `refund`, `forfeit`) negative. So the balance is the bonus alone when
 * the only positive rows are `signup_bonus`, and something of it is left.
 * A ledger longer than one page answers no: a lot on a later page cannot
 * be seen, and "N Credits" is true of any balance where "Welcome credits"
 * is not. */
function isSignupBonusAlone({ balance, ledger }: Pick<Balance, 'balance' | 'ledger'>): boolean {
	const lots = ledger.items.filter((entry) => entry.quantity > 0);
	return balance > 0 && !ledger.hasMore && lots.length > 0 && lots.every((entry) => entry.origin === 'signup_bonus');
}

/** The balance in words, for the two sentences that say it before a
 * Credit is spent (#1612): "3 Welcome credits" where it is the signup
 * bonus alone -- the name the ledger already gives that origin -- and
 * "N Credits" in each other case. One Credit is singular. */
export function creditCount(loaded: Pick<Balance, 'balance' | 'ledger'>): string {
	const noun = isSignupBonusAlone(loaded) ? 'Welcome credit' : 'Credit';
	return `${loaded.balance} ${noun}${loaded.balance === 1 ? '' : 's'}`;
}

/** A ledger quantity with its sign always shown -- a credit reads "+3", a
 * debit reads "-1" on its own, with nothing to compare it to in the same
 * cell (#509). */
export function formatSignedQuantity(quantity: number): string {
	return `${quantity > 0 ? '+' : ''}${quantity}`;
}

/** Exported for `billing/+page.ts` (#471), which needs the response's raw
 * status to distinguish a role refusal (403) from any other failure --
 * `loadBalance` below discards it. `cursor` is for `loadLedgerPage`
 * below -- the balance-and-ledger endpoint doubles as the ledger's own
 * paged read, mirroring `practiceInvoicesPath`'s optional cursor. */
export function billingPath(practiceId: string, cursor?: string): string {
	const path = `/api/practices/${practiceId}/billing`;
	return cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path;
}

/** Loads a Practice's current balance and ledger history. Throws with the
 * response body text on a non-2xx response, mirroring loadTemplate's
 * error-surfacing convention. */
export async function loadBalance(fetcher: Fetcher, practiceId: string): Promise<Balance> {
	const response = await fetcher(billingPath(practiceId));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readJson(response);
}

/** Loads one page of the ledger, appended by `PaginatedList` as an
 * Owner/Admin scrolls past the load's first page (#446, #853). The
 * endpoint answers the whole `Balance` payload even for a paged
 * request -- the balance itself is discarded here, the same as
 * `+page.svelte`'s pre-#853 inline read did. Throws with the response
 * body text on a non-2xx response, mirroring `loadBalance`'s
 * error-surfacing convention. */
export async function loadLedgerPage(fetcher: Fetcher, practiceId: string, cursor: string): Promise<LedgerPage> {
	const response = await fetcher(billingPath(practiceId, cursor));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const loaded: Balance = await readJson(response);
	return loaded.ledger;
}

/** Starts a credit purchase for `quantity` credits and returns the
 * Stripe-hosted Checkout URL the caller's browser must navigate to (#110).
 * Throws with the response body text on a non-2xx response -- e.g. a
 * Doula attempting the request, which the backend's `RequireOwnerOrAdmin`
 * rejects (#257). */
export async function purchaseCredits(
	fetcher: Fetcher,
	practiceId: string,
	quantity: number
): Promise<string> {
	const response = await fetcher(`${billingPath(practiceId)}/purchases`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ quantity })
	});
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	const body: { checkoutUrl: string } = await readJson(response);
	return body.checkoutUrl;
}
