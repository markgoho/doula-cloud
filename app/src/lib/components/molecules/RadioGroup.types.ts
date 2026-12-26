/**
 * The id a group's own option carries (`id="{name}-{option.value}"`)
 * -- exported so a caller building a `FormError`'s `targetId` for this
 * group's first option (#1228: `InvoiceSection`'s Method,
 * `OfferSection`'s Doula, the same trick `endingReasonFieldId` uses on
 * the Engagement detail page) constructs the same string this
 * component does, rather than a third hand-rolled copy of the
 * template literal agreeing with it by coincidence.
 */
export function radioFieldId(name: string, value: string): string {
	return `${name}-${value}`;
}

/**
The words of a label or of what is typed, with no accents, case or marks, so "jose" finds José.
*/
export function wordsOf(text: string): string[] {
	return text
		.normalize('NFD')
		.replaceAll(/\p{M}/gu, '')
		.toLocaleLowerCase('en-US')
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean);
}
