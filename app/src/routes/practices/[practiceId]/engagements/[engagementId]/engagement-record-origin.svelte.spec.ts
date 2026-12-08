import { beforeEach, describe, expect, it, vi } from 'vitest';
import { originFrom, trackRecordOrigin } from '#lib/listOrigin.svelte.js';
import { recordOrigin } from '#lib/recordOrigin.svelte.js';

const navigation = vi.hoisted(() => ({
	afterNavigate: undefined as ((navigation: { from: { url: URL } | undefined }) => void) | undefined
}));
vi.mock('$app/navigation', () => ({
	afterNavigate: (callback: (navigation: { from: { url: URL } | undefined }) => void) => {
		navigation.afterNavigate = callback;
	}
}));

const listPaths = { schedule: '/p/schedule', invoices: '/p/invoices' };
const engagementPath = '/p/engagements/e1';
const arrive = (path: string | undefined) =>
	navigation.afterNavigate?.({ from: path ? { url: new URL(`https://example.test${path}`) } : undefined });

function setup() {
	trackRecordOrigin(
		() => listPaths,
		() => engagementPath
	);
}

describe('originFrom', () => {
	it('names the list an address is, ignoring its filters', () => {
		expect(originFrom(new URL('https://example.test/p/invoices?view=unpaid'), listPaths)).toBe('invoices');
	});

	it('names nothing for another address or none', () => {
		expect(originFrom(new URL('https://example.test/p/clients'), listPaths)).toBeUndefined();
		expect(originFrom(undefined, listPaths)).toBeUndefined();
	});
});

describe('trackRecordOrigin', () => {
	beforeEach(() => {
		recordOrigin.list = undefined;
	});

	it('tells the top bar which list the record was reached from', () => {
		setup();
		arrive('/p/schedule?window=next30');

		expect(recordOrigin.list).toBe('schedule');
	});

	it('keeps the list while the page moves within itself', () => {
		setup();
		arrive('/p/invoices?view=unpaid');
		arrive(engagementPath);

		expect(recordOrigin.list).toBe('invoices');
	});

	it('forgets it when the page is reached from anywhere else', () => {
		setup();
		arrive('/p/schedule');
		arrive('/p/clients/c1');

		expect(recordOrigin.list).toBeUndefined();
	});

	it('names no list after a cold load or a typed address', () => {
		setup();
		arrive('/p/schedule');
		arrive(undefined);

		expect(recordOrigin.list).toBeUndefined();
		arrive('/p/schedule');
		expect(() => navigation.afterNavigate?.({ from: { url: JSON.parse('null') as URL } })).not.toThrow();
		expect(recordOrigin.list).toBeUndefined();
	});
});
