import type { BillNote } from '#lib/legislation.js';

/**
 * Hand-written notes on the bills /doula-legislation lists (#3242), keyed by
 * jurisdiction, bill number and the session's first year (`noteKey`). A
 * `note` is a plain-English line read from the bill's own text, shown under
 * the legislature's title. An `exclude` takes a bill the search matched off
 * the list, and says why. Every other bill shows only the legislature's own
 * words. Each note goes through copy review (docs/copy/doula-legislation.md).
 */
export const LEGISLATION_NOTES: Record<string, BillNote> = {
	'NY S8622 2025': {
		note: 'Asks the state Department of Health to study how hospitals and birth centers work with doulas, and recommend how the state could designate doula-friendly places. The report is due by December 31, 2027. The bill sets no new rule for hospitals.'
	}
};
