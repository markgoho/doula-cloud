import { describe, expect, it, vi } from 'vitest';
import type { ListReturn } from './listReturn.js';

vi.mock('$app/navigation', () => ({ beforeNavigate: vi.fn(), snapshot: vi.fn() }));

const { restoreList } = await import('./listReturn.js');

function setup(growsBy: number) {
	const list = {
		inFlight: undefined as Promise<void> | undefined,
		loadMore: vi.fn(async () => {})
	};
	const link = document.createElement('a');
	const focus = vi.spyOn(link, 'focus');
	vi.spyOn(link, 'scrollIntoView').mockImplementation(() => {});
	const rowLink = vi.fn(() => link);
	vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => {});
	const returns = { pagesLoaded: 1, navigations: 0 };
	const restore = (back: ListReturn) =>
		restoreList(back, {
			pagesLoaded: () => returns.pagesLoaded,
			navigations: () => returns.navigations,
			loadMore: async () => {
				await list.loadMore();
				returns.pagesLoaded += growsBy > 0 ? 1 : 0;
				return growsBy > 0;
			},
			inFlight: () => list.inFlight,
			rowLink
		});
	return { list, focus, rowLink, returns, restore };
}

describe('restoreList', () => {
	it('reads the pages again that it held, then puts focus back on the row', async () => {
		const { returns, restore, focus, rowLink } = setup(1);

		await restore({ pages: 3, scrollY: 40, rowId: 'row-1' });

		expect(returns.pagesLoaded).toBe(3);
		expect(rowLink).toHaveBeenCalledWith('row-1');
		expect(focus).toHaveBeenCalled();
	});

	it('waits for a page already loading, rather than taking it for the end', async () => {
		const { returns, restore, list, focus } = setup(1);
		list.inFlight = (async () => {
			await Promise.resolve();
			list.inFlight = undefined;
			returns.pagesLoaded = 3;
		})();

		await restore({ pages: 3, scrollY: 0, rowId: 'row-1' });

		expect(list.loadMore).not.toHaveBeenCalled();
		expect(focus).toHaveBeenCalled();
	});

	it('stops when the pages run out, and still puts the list back', async () => {
		const { restore, list, focus } = setup(0);

		await restore({ pages: 4, scrollY: 0, rowId: 'row-1' });

		expect(list.loadMore).toHaveBeenCalledTimes(1);
		expect(focus).toHaveBeenCalled();
	});

	it('leaves the list alone when the reader moves on while it reads', async () => {
		const { returns, restore, focus } = setup(1);
		const restoring = restore({ pages: 3, scrollY: 0, rowId: 'row-1' });

		returns.navigations += 1;
		await restoring;

		expect(focus).not.toHaveBeenCalled();
	});

	it('only scrolls when the reader left from no row', async () => {
		const { restore, rowLink } = setup(0);

		await restore({ pages: 1, scrollY: 40 });

		expect(rowLink).not.toHaveBeenCalled();
	});
});
