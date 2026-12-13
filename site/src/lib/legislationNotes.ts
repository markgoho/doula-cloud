import type { BillNote } from '#lib/legislation.js';

/**
 * Hand-written notes on the bills /doula-legislation lists (#3242), keyed by
 * jurisdiction, bill number and the session's first year (`noteKey`). A
 * `note` is a plain-English line read from the bill's own text, shown under
 * the legislature's title. An `exclude` takes a bill the search matched off
 * the list, and says why. A note takes the place of software's summary
 * (#3304). Each note goes through copy review (docs/copy/doula-legislation.md).
 */
export const LEGISLATION_NOTES: Record<string, BillNote> = {};
