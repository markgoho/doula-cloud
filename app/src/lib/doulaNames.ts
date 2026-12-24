/**
The characters a table's Doula cell holds on one line.
*/
export const DOULA_CELL_FITS = 16;

export interface DoulaWords {
	/**
	Every name, the reader first as 'You', for a card and a screen reader.
	*/
	full: string;
	/**
	What a one-line cell draws: all the names where they fit, else the first and a count.
	*/
	lead: string;
	/**
	How many names the one-line cell leaves out of `lead`.
	*/
	more: number;
}

/**
 * Each Doula with the id their circle is drawn from, the reader first as 'You'.
 */
export function namedDoulas(names: readonly string[], ids: readonly string[] = [], readerId = ''): { id: string; name: string }[] {
	const named = names.map((name, index) => {
		const id = ids[index] ?? name;
		return { id, name: id === readerId ? 'You' : name };
	});
	return [...named.filter((doula) => doula.id === readerId), ...named.filter((doula) => doula.id !== readerId)];
}

/**
 * How a row names its Doulas (#2958). The reader is 'You' wherever she is
 * one, and first, so she finds herself; two names are both drawn where they
 * fit the cell, and a longer list is its first name and how many more.
 */
export function doulaWords(
	names: readonly string[],
	ids: readonly string[] = [],
	readerId = '',
	fits = DOULA_CELL_FITS
): DoulaWords {
	const isReader = (index: number) => readerId !== '' && ids[index] === readerId;
	const readerIndex = names.findIndex((_, index) => isReader(index));
	const named = names.map((name, index) => (isReader(index) ? 'You' : name));
	const ordered = readerIndex > 0 ? ['You', ...named.filter((_, index) => index !== readerIndex)] : named;
	const full = ordered.join(', ');
	if (full.length <= fits) return { full, lead: full, more: 0 };
	return { full, lead: ordered.slice(0, 1).join(''), more: ordered.length - 1 };
}
