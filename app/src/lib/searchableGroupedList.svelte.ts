import { untrack } from 'svelte';
import { PaginatedList, type CursorPage } from './paginatedList.svelte.js';

export interface SearchableGroupedListOptions<Group extends string, Item, Pages extends Record<Group, CursorPage<Item>>> {
	groups: readonly Group[];
	data: () => { groups: Pages } | undefined;
	isReading: () => boolean;
	hasReadFailed: () => boolean;
	onRetry: () => Promise<void>;
	/**
	What the reads are narrowed by: a new value reads a typed search again.
	*/
	readKey: () => string;
	readPages: (search: string) => Promise<Pages>;
	readPage: (group: Group, search: string, cursor: string) => Promise<CursorPage<Item>>;
	onAdopt?: (pages: Pages) => void;
	loadFailed: string;
	loadMoreFailed: string;
}

/**
 * A list drawn in groups, each paging on its own, with one search over all of
 * them. Construct it while a component initializes: it runs effects.
 */
export class SearchableGroupedList<Group extends string, Item, Pages extends Record<Group, CursorPage<Item>>> {
	#searched = $state('');
	#shownSearch = $state('');
	#hasSearchFailed = $state(false);
	#isSearching = $state(false);
	#firstPages = $state.raw<Pages>();
	#latestSearch = 0;
	#options: SearchableGroupedListOptions<Group, Item, Pages>;

	typed = $state('');
	tryAgain = (): Promise<void> => (this.#searched === '' ? this.#options.onRetry() : this.#readSearch(this.#searched));

	readonly lists: Record<Group, PaginatedList<Item>>;

	constructor(options: SearchableGroupedListOptions<Group, Item, Pages>) {
		this.#options = options;
		this.lists = Object.fromEntries(
			options.groups.map((group) => [
				group,
				new PaginatedList<Item>({
					first: { items: [], hasMore: false },
					loadPage: async (cursor) => {
						try {
							return await options.readPage(group, this.#shownSearch, cursor);
						} catch {
							throw new Error(options.loadMoreFailed);
						}
					},
					failureMessage: options.loadMoreFailed
				})
			])
		) as Record<Group, PaginatedList<Item>>;

		$effect(() => {
			const wanted = this.typed.trim();
			const timer = setTimeout(() => (this.#searched = wanted), 250);
			return () => clearTimeout(timer);
		});

		let adopted: { groups: Pages } | undefined;
		$effect(() => {
			const landed = options.data();
			if (!landed || this.#searched !== '') return;
			untrack(() => {
				if (landed === adopted && this.#shownSearch === '') return;
				adopted = landed;
				this.#hasSearchFailed = false;
				this.#adopt(landed.groups, '');
			});
		});

		const readKey = $derived(options.readKey());
		$effect(() => {
			const wanted = this.#searched;
			if (wanted === '') {
				this.#latestSearch += 1;
				this.#isSearching = false;
				return;
			}
			void readKey;
			untrack(() => void this.#readSearch(wanted));
		});
	}

	#adopt(pages: Pages, search: string) {
		this.#shownSearch = search;
		this.#firstPages = pages;
		for (const group of this.#options.groups) this.lists[group].reset(pages[group]);
		this.#options.onAdopt?.(pages);
	}

	async #readSearch(search: string) {
		const thisSearch = ++this.#latestSearch;
		this.#isSearching = true;
		try {
			const pages = await this.#options.readPages(search);
			if (thisSearch !== this.#latestSearch) return;
			this.#hasSearchFailed = false;
			this.#adopt(pages, search);
		} catch {
			if (thisSearch === this.#latestSearch) this.#hasSearchFailed = true;
		} finally {
			if (thisSearch === this.#latestSearch) this.#isSearching = false;
		}
	}

	/**
	The search the rows on screen answer, which lags what is typed.
	*/
	get shownSearch(): string {
		return this.#shownSearch;
	}

	get firstPages(): Pages | undefined {
		return this.#firstPages;
	}

	get readFailure(): string {
		if (this.#hasSearchFailed) return 'Your search did not run.';
		return this.#options.hasReadFailed() ? this.#options.loadFailed : '';
	}

	get isBusy(): boolean {
		return this.#isSearching || (this.#searched === '' && this.#shownSearch !== '' && !this.#options.isReading());
	}

	/**
	After a write: the route reads again, then a typed search does.
	*/
	async readAgain(): Promise<void> {
		await this.#options.onRetry();
		if (this.#searched !== '') await this.#readSearch(this.#searched);
	}
}
