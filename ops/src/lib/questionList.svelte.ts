import { PagedList } from './pagedList.svelte.ts';
import { filterOf, searchQuestions, withMarks, type QuestionPage, type QuestionSummary, type QuestionView } from './questions.ts';

/**
 * The Questions list with its filter and search. It outlives the list's own
 * page, so an opened question leads back to the rows as they were left.
 */
export class QuestionList {
	#onsignedout: () => unknown;
	#fetcher: typeof fetch;
	#latest: PagedList<QuestionSummary> | undefined;
	/**
	The rows on screen: the ones before stay until a new filter or search answers.
	*/
	#shown = $state.raw<PagedList<QuestionSummary>>();

	/**
	The filter in the address the list was last read for.
	*/
	slug = $state<string>();
	/**
	What was last searched for. Never in the address.
	*/
	words = $state('');
	spending = $state.raw<Pick<QuestionPage, 'spentNanoUsd' | 'limitNanoUsd'>>();
	isReading = $state(false);

	constructor(onsignedout: () => unknown, fetcher: typeof fetch) {
		this.#onsignedout = onsignedout;
		this.#fetcher = fetcher;
	}

	get #loaded() {
		return this.#shown?.state.status === 'loaded' ? this.#shown.state : undefined;
	}

	get isLoaded(): boolean {
		return this.#loaded !== undefined;
	}

	get items(): QuestionSummary[] {
		return this.#loaded?.items ?? [];
	}

	get hasMore(): boolean {
		return this.#loaded?.nextCursor !== undefined;
	}

	get isLoadingMore(): boolean {
		return this.#shown?.isLoadingMore ?? false;
	}

	get errors() {
		return this.#shown?.errors ?? [];
	}

	/**
	Reads the list for a filter and a search, unless it already holds that one.
	*/
	async show(slug: string | undefined, words: string): Promise<void> {
		if (this.#latest && slug === this.slug && words === this.words && this.errors.length === 0) return;
		this.slug = slug;
		this.words = words;
		const list = new PagedList<QuestionSummary>(
			async (cursor) => {
				const page = await searchQuestions(filterOf(slug), words, cursor, this.#fetcher);
				if (page.kind === 'ok') this.spending = page.value;
				return page;
			},
			() => this.#onsignedout()
		);
		this.#latest = list;
		this.isReading = true;
		await list.load();
		// A slow answer to the search before can't replace this one.
		if (this.#latest !== list) return;
		this.#shown = list;
		this.isReading = false;
	}

	async more(): Promise<void> {
		await this.#shown?.more();
	}

	/**
	Shows a question's marks on its row once they have changed.
	*/
	marked(question: QuestionView): void {
		const loaded = this.#loaded;
		if (loaded) loaded.items = loaded.items.map((row) => withMarks(row, question));
	}
}
