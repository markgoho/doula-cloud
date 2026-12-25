import { CONNECTION_PROBLEM } from './formErrors.js';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CursorPage } from './paginatedList.svelte.js';
import { SearchableGroupedList } from './searchableGroupedList.svelte.js';

type Group = 'open' | 'done';
type Pages = Record<Group, CursorPage<string>>;

const pageOf = (items: string[], hasMore = false): CursorPage<string> => ({
	items,
	hasMore,
	nextCursor: hasMore ? 'cursor-1' : undefined
});
const pagesOf = (name: string, hasMore = false): Pages => ({ open: pageOf([name], hasMore), done: pageOf([]) });

const stops: (() => void)[] = [];

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	for (const stop of stops) stop();
	stops.length = 0;
	vi.useRealTimers();
});

async function settle() {
	await vi.advanceTimersByTimeAsync(0);
	flushSync();
}

function setup({ hasData = true } = {}) {
	let data = $state.raw<{ groups: Pages } | undefined>(hasData ? { groups: pagesOf('every') } : undefined);
	let isReading = $state(false);
	let hasReadFailed = $state(false);
	let narrowing = $state('any');

	const onRetry = vi.fn(async () => {});
	const onAdopt = vi.fn();
	const readPages = vi.fn(async (search: string) => pagesOf(`found ${search}`));
	const readPage = vi.fn(async (group: Group, search: string, cursor: string) => pageOf([`${group} ${search} ${cursor}`]));

	let list!: SearchableGroupedList<Group, string, Pages>;
	stops.push(
		$effect.root(() => {
			list = new SearchableGroupedList<Group, string, Pages>({
				groups: ['open', 'done'],
				data: () => data,
				isReading: () => isReading,
				hasReadFailed: () => hasReadFailed,
				onRetry,
				readKey: () => narrowing,
				readPages,
				readPage,
				onAdopt,
				loadFailed: 'Your things did not load.',
				loadMoreFailed: 'More things did not load.'
			});
		})
	);
	flushSync();

	return {
		list,
		onRetry,
		onAdopt,
		readPages,
		readPage,
		shown: () => list.lists.open.items,
		type: async (text: string) => {
			list.typed = text;
			flushSync();
			await vi.advanceTimersByTimeAsync(250);
			flushSync();
			await settle();
		},
		land: (name: string) => {
			data = { groups: pagesOf(name, true) };
			flushSync();
		},
		setReading: (isNow: boolean) => {
			isReading = isNow;
			flushSync();
		},
		failRead: () => {
			hasReadFailed = true;
			flushSync();
		},
		narrow: async (next: string) => {
			narrowing = next;
			flushSync();
			await settle();
		}
	};
}

function held() {
	const answer = Promise.withResolvers<Pages>();
	return { ...answer, read: () => answer.promise };
}

describe('SearchableGroupedList', () => {
	it('draws the page the route read, once it lands', () => {
		const { list, shown, land, onAdopt } = setup({ hasData: false });
		expect(list.firstPages).toBeUndefined();

		land('every');

		expect(shown()).toEqual(['every']);
		expect(list.firstPages?.open.items).toEqual(['every']);
		expect(onAdopt).toHaveBeenCalledExactlyOnceWith(list.firstPages);
	});

	it('waits a moment before it reads what was typed, trimmed', async () => {
		const { list, shown, readPages } = setup();

		list.typed = 'an';
		flushSync();
		await vi.advanceTimersByTimeAsync(249);
		list.typed = ' anne ';
		flushSync();
		await vi.advanceTimersByTimeAsync(249);
		expect(readPages).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		flushSync();
		await settle();

		expect(readPages).toHaveBeenCalledExactlyOnceWith('anne');
		expect(list.shownSearch).toBe('anne');
		expect(shown()).toEqual(['found anne']);
	});

	it('pages a group under the search on screen, and says when the next page did not load', async () => {
		const { list, type, readPages, readPage } = setup();
		readPages.mockResolvedValueOnce(pagesOf('found', true));
		await type('anne');

		readPage.mockRejectedValueOnce(new TypeError('offline'));
		await list.lists.open.loadMore();
		expect(list.lists.open.loadMoreError).toBe(CONNECTION_PROBLEM);

		await list.lists.open.loadMore();
		expect(readPage).toHaveBeenLastCalledWith('open', 'anne', 'cursor-1');
		expect(list.lists.open.items).toEqual(['found', 'open anne cursor-1']);
	});

	it('drops an answer that lands after a later search has', async () => {
		const { list, shown, type, readPages } = setup();
		const first = held();
		readPages.mockImplementationOnce(first.read);

		await type('an');
		await type('anne');
		first.resolve(pagesOf('late'));
		await settle();

		expect(shown()).toEqual(['found anne']);
		expect(list.shownSearch).toBe('anne');
		expect(list.isBusy).toBe(false);
	});

	it('drops a failure that lands after a later search has, and stays busy for the later one', async () => {
		const { list, type, readPages } = setup();
		const first = held();
		const second = held();
		readPages.mockImplementationOnce(first.read).mockImplementationOnce(second.read);

		await type('an');
		await type('anne');
		first.reject(new Error('refused'));
		await settle();

		expect(list.readFailure).toBe('');
		expect(list.isBusy).toBe(true);
	});

	it('drops an answer that lands after the search was cleared', async () => {
		const { list, shown, type, readPages } = setup();
		const first = held();
		readPages.mockImplementationOnce(first.read);

		await type('anne');
		expect(list.isBusy).toBe(true);
		await type('');
		first.resolve(pagesOf('late'));
		await settle();

		expect(shown()).toEqual(['every']);
		expect(list.isBusy).toBe(false);
	});

	it('draws the whole list again when a search is cleared, busy while the route reads', async () => {
		const { list, shown, type, setReading, land } = setup();
		await type('anne');

		setReading(true);
		await type('');
		expect(shown()).toEqual(['every']);
		expect(list.shownSearch).toBe('');

		await type('anne');
		land('newer');
		expect(shown()).toEqual(['found anne']);
		await type('');
		expect(shown()).toEqual(['newer']);
	});

	it('is busy after a search is cleared until the route has a page to draw', async () => {
		const { list, type } = setup({ hasData: false });
		await type('anne');

		await type('');

		expect(list.isBusy).toBe(true);
	});

	it('says the search did not run, and runs it again', async () => {
		const { list, shown, type, readPages, onRetry } = setup();
		readPages.mockRejectedValueOnce(new Error('refused'));

		await type('anne');
		expect(list.readFailure).toBe('Your search did not run.');
		expect(list.isBusy).toBe(false);

		await list.tryAgain();

		expect(onRetry).not.toHaveBeenCalled();
		expect(list.readFailure).toBe('');
		expect(shown()).toEqual(['found anne']);
	});

	it('forgets a failed search once the whole list is drawn again', async () => {
		const { list, type, readPages } = setup();
		await type('an');
		readPages.mockRejectedValueOnce(new Error('refused'));
		await type('anne');

		await type('');

		expect(list.readFailure).toBe('');
	});

	it('forgets a failed first search once it is cleared, and still says the route read failed', async () => {
		const { list, type, failRead, readPages } = setup({ hasData: false });
		readPages.mockRejectedValueOnce(new Error('refused'));
		await type('anne');

		await type('');
		expect(list.readFailure).toBe('');

		failRead();
		expect(list.readFailure).toBe('Your things did not load.');
	});

	it('says the route read failed, and runs that read again', async () => {
		const { list, failRead, readPages, onRetry } = setup({ hasData: false });
		failRead();

		expect(list.readFailure).toBe('Your things did not load.');
		await list.tryAgain();

		expect(onRetry).toHaveBeenCalledOnce();
		expect(readPages).not.toHaveBeenCalled();
	});

	it('reads a typed search again when what the reads are narrowed by changes', async () => {
		const { type, narrow, land, readPages } = setup();
		await narrow('mine');
		expect(readPages).not.toHaveBeenCalled();
		await type('anne');

		land('newer');
		await narrow('mine');
		expect(readPages).toHaveBeenCalledOnce();

		await narrow('any');
		expect(readPages).toHaveBeenCalledTimes(2);
		expect(readPages).toHaveBeenLastCalledWith('anne');
	});

	it('reads the route again after a write, then a typed search', async () => {
		const { list, type, readPages, onRetry } = setup();
		await list.readAgain();
		expect(readPages).not.toHaveBeenCalled();
		await type('anne');

		await list.readAgain();

		expect(onRetry).toHaveBeenCalledTimes(2);
		expect(readPages).toHaveBeenCalledTimes(2);
	});
});
