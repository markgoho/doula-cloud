/*
 * The interface answers the data (ADR-0077): a list gains a search box past
 * ten items, so a doula with three Invoices never sees one. One number for
 * every list, here, so a list does not pick its own. The one exception is a
 * Client pick list in a Drawer (Add to a Client, Add a Visit): a dialog never
 * scrolls, so it draws five at most and keeps a search from the sixth.
 */
export const SEARCH_PAST_ITEMS = 10;
export const DRAWER_ITEMS_SHOWN = 5;

export function drawerRows<T>(found: readonly T[], hasNextPage = false): { choices: T[]; hasMore: boolean } {
	return { choices: found.slice(0, DRAWER_ITEMS_SHOWN), hasMore: hasNextPage || found.length > DRAWER_ITEMS_SHOWN };
}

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

export interface SearchResultWordsInput {
	count: number;
	one: string;
	many: string;
	none: string;
	hasMore?: boolean;
}

export function searchResultWords({ count, one, many, none, hasMore = false }: SearchResultWordsInput): string {
	if (count === 0 && !hasMore) return none;
	const words = `${count} ${count === 1 ? one : many}`;
	return hasMore ? `${words} shown` : words;
}
