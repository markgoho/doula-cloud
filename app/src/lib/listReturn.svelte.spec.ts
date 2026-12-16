import { describe, expect, it, vi } from 'vitest';
import { keepListReturn } from './listReturn.js';

const navigation = vi.hoisted(() => ({
	leave: undefined as ((to: { url: URL } | undefined) => void) | undefined,
	capture: () => ({}) as unknown
}));

vi.mock('$app/navigation', () => ({
	beforeNavigate: (callback: (navigation: { to: { url: URL } | undefined }) => void) => {
		navigation.leave = (to) => callback({ to });
	},
	snapshot: (handlers: { capture: () => unknown }) => {
		navigation.capture = handlers.capture;
	}
}));

function setup() {
	keepListReturn({
		id: 'list',
		pagesLoaded: () => 2,
		rowOf: (to) => to.searchParams.get('row') ?? undefined,
		restore: () => {}
	});
}

describe('keepListReturn', () => {
	it('captures the row a navigation leaves for', () => {
		setup();

		navigation.leave?.({ url: new URL('https://example.test/x?row=inv-1') });

		expect(navigation.capture()).toMatchObject({ pages: 2, rowId: 'inv-1' });
	});

	it('captures no row when the navigation leaves the app', () => {
		setup();

		navigation.leave?.(undefined);

		expect(navigation.capture()).toMatchObject({ pages: 2, rowId: undefined });
	});

	it('waits for a page already loading, rather than taking it for the end', async () => {
		const { returns, list, link } = setup(1);
		list.inFlight = (async () => {
			await Promise.resolve();
			list.inFlight = undefined;
			list.items.push(0);
			returns.pagesLoaded = 3;
		})();

		await returns.restore({ pages: 3, scrollY: 0, rowId: 'row-1' });

		expect(list.loadMore).not.toHaveBeenCalled();
		expect(link.focus).toHaveBeenCalled();
	});

	it('stops when the pages run out, and still puts the list back', async () => {
		const { returns, list, link } = setup(0);

		await returns.restore({ pages: 4, scrollY: 0, rowId: 'row-1' });

		expect(list.loadMore).toHaveBeenCalledTimes(1);
		expect(link.focus).toHaveBeenCalled();
	});

	it('leaves the list alone when the reader moves on while it reads', async () => {
		const { returns, link } = setup(1);
		const restoring = returns.restore({ pages: 3, scrollY: 0, rowId: 'row-1' });

		returns.leave();
		await restoring;

		expect(link.focus).not.toHaveBeenCalled();
	});
});
