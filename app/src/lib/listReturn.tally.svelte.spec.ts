import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ beforeNavigate: vi.fn(), snapshot: vi.fn() }));

const { tallyListReturns } = await import('./listReturn.js');

function setup(growsBy: number) {
	const list = {
		items: [1, 2] as unknown[],
		inFlight: undefined as Promise<void> | undefined,
		loadMore: vi.fn(async () => {
			for (let added = 0; added < growsBy; added += 1) list.items.push(added);
		})
	};
	const link = document.createElement('a');
	const focus = vi.spyOn(link, 'focus');
	vi.spyOn(link, 'scrollIntoView').mockImplementation(() => {});
	const rowLink = vi.fn(() => link);
	vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => {});
	return { list, link, focus, rowLink, returns: tallyListReturns(list, rowLink) };
}

describe('tallyListReturns', () => {
	it('counts a page it loaded, and says none when the list did not grow', async () => {
		const grown = setup(2);
		expect(await grown.returns.didLoadMore()).toBe(true);
		expect(grown.returns.pagesLoaded).toBe(2);

		const flat = setup(0);
		expect(await flat.returns.didLoadMore()).toBe(false);
		expect(flat.returns.pagesLoaded).toBe(1);
	});

	it('forgets what it held when the reader leaves, and counts the move', () => {
		const { returns } = setup(0);
		returns.held = { pages: 2, scrollY: 10 };

		returns.leave();

		expect(returns.held).toBeUndefined();
		expect(returns.navigations).toBe(1);
	});

	it('reads the pages again that it held, then puts focus back on the row', async () => {
		const { returns, focus, rowLink } = setup(1);

		await returns.restore({ pages: 3, scrollY: 40, rowId: 'row-1' });

		expect(returns.pagesLoaded).toBe(3);
		expect(rowLink).toHaveBeenCalledWith('row-1');
		expect(focus).toHaveBeenCalled();
	});

	it('waits for a page already loading, rather than taking it for the end', async () => {
		const { returns, list, focus } = setup(1);
		list.inFlight = (async () => {
			await Promise.resolve();
			list.inFlight = undefined;
			list.items.push(0);
			returns.pagesLoaded = 3;
		})();

		await returns.restore({ pages: 3, scrollY: 0, rowId: 'row-1' });

		expect(list.loadMore).not.toHaveBeenCalled();
		expect(focus).toHaveBeenCalled();
	});

	it('stops when the pages run out, and still puts the list back', async () => {
		const { returns, list, focus } = setup(0);

		await returns.restore({ pages: 4, scrollY: 0, rowId: 'row-1' });

		expect(list.loadMore).toHaveBeenCalledTimes(1);
		expect(focus).toHaveBeenCalled();
	});

	it('leaves the list alone when the reader moves on while it reads', async () => {
		const { returns, focus } = setup(1);
		const restoring = returns.restore({ pages: 3, scrollY: 0, rowId: 'row-1' });

		returns.leave();
		await restoring;

		expect(focus).not.toHaveBeenCalled();
	});

	it('only scrolls when the reader left from no row', async () => {
		const { returns, rowLink } = setup(0);

		await returns.restore({ pages: 1, scrollY: 40 });

		expect(rowLink).not.toHaveBeenCalled();
	});
});
