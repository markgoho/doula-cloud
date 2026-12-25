/**
 * The most choices a filter shows as boxes (ADR-0089): past this many in one
 * group, it is a dropdown.
 */
export const MOST_BOXES = 5;

/**
 * Several values in one part of an address, joined by commas: `?kind=care,money`.
 */
export function severalOf(text: string): string[] {
	return text.split(',').filter(Boolean);
}

/**
 * The same values with one switched on, or off where it was on.
 */
export function toggled(values: readonly string[], value: string): string[] {
	return values.includes(value) ? values.filter((each) => each !== value) : [...values, value];
}
