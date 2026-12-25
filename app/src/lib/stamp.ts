import { formatInstantThisYear } from './dates.js';

/**
 * Who did a thing and when (#2104): a Contract's send or signature, a
 * Plan's last save. Mirrors the Go BFF's `activitypage.Stamp`
 * (api/internal/activitypage/latest.go): `by` is already the name the
 * Activity ledger prints for the same person.
 */
export interface Stamp {
	at: string;
	by: string;
}

/**
A Stamp as a summary-list row reads it: "Oct 25 by Priya Raman", with
the year only when it is not this one.
*/
export function stampText(stamp: Stamp, timeZone: string): string {
	return `${formatInstantThisYear(stamp.at, timeZone)} by ${stamp.by}`;
}
