import { describe, expect, it, vi } from 'vitest';
import { loadUntilFound, type PagedList } from './loadUntilFound.js';

function list(pages: number, options: { error?: string; inFlight?: Promise<void> } = {}) {
	const state = { hasMore: pages > 0, loadMoreError: '', inFlight: options.inFlight, loaded: 0 };
	const loadMore = vi.fn(async () => {
		state.loaded += 1;
		state.hasMore = state.loaded < pages;
		state.loadMoreError = options.error ?? '';
	});
	const paged: PagedList = {
		get hasMore() {
			return state.hasMore;
		},
		get loadMoreError() {
			return state.loadMoreError;
		},
		get inFlight() {
			return state.inFlight;
		},
		loadMore
	};
	return { paged, loadMore, state };
}

describe('loadUntilFound', () => {
	it('reads nothing when the item is already there', async () => {
		const first = list(2);

		await loadUntilFound([first.paged], () => true);

		expect(first.loadMore).not.toHaveBeenCalled();
	});

	it('pages every list that has more until the item arrives', async () => {
		const first = list(3);
		const second = list(1);

		await loadUntilFound([first.paged, second.paged], () => first.state.loaded >= 2);

		expect(first.loadMore).toHaveBeenCalledTimes(2);
		expect(second.loadMore).toHaveBeenCalledTimes(1);
	});

	it('stops when no list has another page', async () => {
		const only = list(2);

		await loadUntilFound([only.paged], () => false);

		expect(only.loadMore).toHaveBeenCalledTimes(2);
	});

	it('stops when a page did not load', async () => {
		const failing = list(5, { error: 'More did not load.' });

		await loadUntilFound([failing.paged], () => false);

		expect(failing.loadMore).toHaveBeenCalledTimes(1);
	});

	it('waits for a page already on its way instead of asking again', async () => {
		const busy = list(1);
		busy.state.inFlight = Promise.try(() => {
			busy.state.hasMore = false;
			busy.state.loaded = 1;
		});

		await loadUntilFound([busy.paged], () => busy.state.loaded > 0);

		expect(busy.loadMore).not.toHaveBeenCalled();
	});
});
