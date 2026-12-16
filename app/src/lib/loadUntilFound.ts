export interface PagedList {
	readonly hasMore: boolean;
	readonly loadMoreError: string;
	readonly inFlight: Promise<void> | undefined;
	loadMore(): Promise<void>;
}

/**
 * Pages a screen's lists until the item an address names has arrived: a
 * chosen item on a later page is still opened, whichever list holds it.
 * Stops when it is found, when no list has a next page, or when a page
 * fails to load.
 */
export async function loadUntilFound(lists: readonly PagedList[], isFound: () => boolean): Promise<void> {
	while (!isFound()) {
		const next = lists.filter((list) => list.hasMore);
		if (next.length === 0) return;
		await Promise.all(next.map((list) => list.inFlight ?? list.loadMore()));
		if (next.some((list) => list.loadMoreError !== '')) return;
	}
}
