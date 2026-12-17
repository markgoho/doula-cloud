const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase() + text.slice(1);

/**
 * The words of the way out of an empty filter, built from the label of the
 * filter it goes to, so the link and the control it lands on cannot disagree:
 * "Current" gives "Show current Clients". A label that already says what it
 * lists ("Next 30 days") takes no noun.
 */
export function showFilterLabel(filterLabel: string, noun = ''): string {
	return ['Show', lowerFirst(filterLabel), noun].filter(Boolean).join(' ');
}

/**
 * The way out where it goes to the list with nothing narrowing it, which no
 * filter has a label for.
 */
export function showAllLabel(noun: string): string {
	return `Show all ${noun}`;
}
