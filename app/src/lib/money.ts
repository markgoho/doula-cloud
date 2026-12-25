/**
 * The one money formatter for `app/` (#285). `invoice.ts`'s `formatAmount`
 * and `offer.ts`'s `formatFee` each held their own copy of this same
 * cents-to-currency-string conversion, hardcoded to USD and 'en-US' --
 * both now delegate here, and the Billing screen and a future marketing
 * surface (#284) read the same currency code Stripe itself returns rather
 * than assuming USD.
 */

/**
 * Renders `unitAmountCents` (a minor-unit integer, e.g. Stripe's own
 * `unit_amount`) in `currency` (an ISO 4217 code, e.g. Stripe's own
 * `currency`), in the reader's own locale -- "$20.00", not a fixed
 * "USD 20.00" every reader sees alike.
 *
 * The divisor is read back off `Intl.NumberFormat` itself rather than
 * assumed to be 100: a zero-decimal currency (e.g. JPY) has no minor
 * unit at all, and a three-decimal one (e.g. BHD) has a thousandth, so
 * only the formatter's own `maximumFractionDigits` says how many places
 * the integer actually carries.
 */
export function formatMoney(unitAmountCents: number, currency: string): string {
	const formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency: currency.toUpperCase() });
	// TypeScript's Intl.ResolvedNumberFormatOptions types this optional
	// generically (it doesn't apply to every `style`), but currency style
	// always sets it -- MDN's own currency example reads it unconditionally.
	/* istanbul ignore next -- currency style always sets maximumFractionDigits; the ?? 2 is a type-narrowing fallback, not a reachable case */
	const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
	return formatter.format(unitAmountCents / 10 ** fractionDigits);
}

const TYPED_DOLLARS = /^\$?\s*(?=\.?\d)((?:\d{1,3}(?:,\d{3})+|\d*)(?:\.\d*)?)$/;

/**
Dollars typed into a `MoneyInput` as whole cents, from zero up, or undefined
where they are not an amount. It takes what a person types or pastes: a "$",
commas between thousands, no cents. Rounded, because 19.99 * 100 is
1998.9999...; the BFF has the last word on every amount.
*/
export function dollarsToCentsOrZero(dollars: string): number | undefined {
	const typed = TYPED_DOLLARS.exec(dollars.trim())?.[1];
	if (typed === undefined) return undefined;
	const cents = Math.round(Number(typed.replaceAll(',', '')) * 100);
	return Number.isSafeInteger(cents) ? cents : undefined;
}

/**
`dollarsToCentsOrZero` where nothing is not an answer.
*/
export function dollarsToCents(dollars: string): number | undefined {
	const cents = dollarsToCentsOrZero(dollars);
	return cents === 0 ? undefined : cents;
}

/** Renders amountCents as a plain "12.00"-shaped string for a form
 * field's own value -- not formatMoney's locale-aware "$12.00", since a
 * form field re-parses what it displays and a currency symbol would have
 * to be stripped back out first. */
export function centsToDollars(amountCents: number): string {
	return (amountCents / 100).toFixed(2);
}
