/*
 * The Practice-wide Billing screen, as the continuum check sees it
 * (#595).
 *
 * The balance and the ledger's first page come from `+page.ts`'s read,
 * which `+page.svelte` hands to `CreditsScreen` once it lands (#2249), so
 * both arrive as a component prop the same way the invoice list
 * fixture's `data` does. The ledger carries no Practice-typed free
 * text (origin is a fixed enum, quantity a number), so this measures a
 * large realistic balance and the widest origin label rather than any
 * hostile string.
 *
 * One session is all this screen has (#928), and now the route says so
 * itself. It reads no role at all: who may be here is ADR-0008's Credit
 * row, the balance read and the purchase both declare
 * `staffauth.OwnerAndAdmin` (`billing/mount.go`), so a Doula's balance
 * read is refused and `+page.svelte` draws the refusal instead of this
 * component (swept as `ErrorPage`'s own demo), and an Owner and
 * an Admin draw the identical screen with the Buy credits button plainly
 * enabled.
 * [#1162](https://github.com/markgoho/doula-cloud/issues/1162) removed the
 * disabled second tree this comment used to have to explain away.
 */
import type { Balance } from '#lib/billing.js';
import { bindPage, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import type { RouteParams as RouteParameters } from './$types';
import Page from './CreditsScreen.svelte';

export const data: Balance = {
	balance: 42,
	ledger: {
		items: [
			{ origin: 'founding_grant', quantity: 20, createdAt: '2026-01-01T00:00:00Z' },
			{ origin: 'purchase', quantity: 30, createdAt: '2026-02-01T00:00:00Z' },
			{
				origin: 'consumption',
				quantity: -1,
				createdAt: '2026-03-02T00:00:00Z',
				engagementId: 'engagement-1',
				clientName: 'Anne-Marie Ochieng-Whitfield-Castellanos'
			},
			{ origin: 'consumption', quantity: -1, createdAt: '2026-03-01T00:00:00Z' }
		],
		hasMore: false
	},
	disputes: [],
	price: { unitAmountCents: 2000, currency: 'usd' }
};

/** While a rise in the price of a Credit is announced and has not
 * started, the screen says one more sentence: the new price and its date
 * (#1834). */
export const withComingPrice: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Billing screen, with a new price coming',
	component: bindPage(Page, { data: { ...data, comingPrice: { unitAmountCents: 2500, currency: 'usd', effective: '2027-03-01' } } })
};

/** An open dispute pauses new work, above the history of the closed ones
 * (#4320). */
export const withDisputes: RouteVariant<RouteParameters> = {
	name: 'The Practice-wide Billing screen, with a disputed purchase',
	component: bindPage(Page, {
		data: {
			...data,
			disputes: [
				{ openedAt: '2026-03-04T15:00:00Z', state: 'open', amountCents: 2_000_000 },
				{ openedAt: '2026-01-04T15:00:00Z', closedAt: '2026-02-04T15:00:00Z', state: 'won', amountCents: 10_000 }
			]
		}
	})
};

export const fixture: RouteFixture<RouteParameters> = {
	name: 'The Practice-wide Billing screen',
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/credits',
	component: bindPage(Page, { data }),
	pageData: {
		session: {
			practiceId: 'practice-1',
			practiceName: 'Riverside Doula Collective',
			roles: ['owner'],
			isContractor: false
		}
	},
	readyText: 'Credits',
	variants: [withComingPrice, withDisputes]
};
