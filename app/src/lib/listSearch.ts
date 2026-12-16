/*
 * The interface answers the data (ADR-0077): a list gains a search box past
 * ten items, so a doula with three Invoices never sees one. One number for
 * every list, here, so a list does not pick its own.
 */
export const SEARCH_PAST_ITEMS = 10;

export interface SearchShownInput {
	/**
	 * How many items the list holds now.
	 */
	count: number;
	/**
	 * A list with a next page is long, whatever the page in hand holds.
	 */
	hasNextPage?: boolean;
	/**
	 * A search is applied. The box stays, so a person who typed a word that
	 * found two items can change it or clear it.
	 */
	isSearching?: boolean;
}

export function isSearchShown({ count, hasNextPage = false, isSearching = false }: SearchShownInput): boolean {
	return isSearching || hasNextPage || count > SEARCH_PAST_ITEMS;
}
