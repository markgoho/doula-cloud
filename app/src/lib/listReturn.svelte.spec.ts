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
});
