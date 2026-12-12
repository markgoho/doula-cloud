import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetOpenedFromSearch, rememberOpenedFromSearch, wasOpenedFromSearch } from './clientSearchStore.js';

function refusing(): never {
	throw new DOMException('denied', 'SecurityError');
}

function memoryStorage() {
	const items = new Map<string, string>();
	return {
		items,
		// eslint-disable-next-line unicorn/no-null -- Storage.getItem returns null for a missing key
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
		removeItem: (key: string) => void items.delete(key)
	};
}

describe('the record origin store (#2754)', () => {
	let storage: ReturnType<typeof memoryStorage>;

	beforeEach(() => {
		storage = memoryStorage();
		vi.stubGlobal('sessionStorage', storage);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('remembers the Client a record was opened for from Find a Client', () => {
		rememberOpenedFromSearch('practice-1', 'client-1');

		expect(wasOpenedFromSearch('practice-1', 'client-1')).toBe(true);
	});

	it('names no other Client, no other Practice and nothing before it is set', () => {
		expect(wasOpenedFromSearch('practice-1', 'client-1')).toBe(false);

		rememberOpenedFromSearch('practice-1', 'client-1');

		expect(wasOpenedFromSearch('practice-1', 'client-2')).toBe(false);
		expect(wasOpenedFromSearch('practice-2', 'client-1')).toBe(false);
	});

	it('is replaced by the next Client opened from the search', () => {
		rememberOpenedFromSearch('practice-1', 'client-1');
		rememberOpenedFromSearch('practice-1', 'client-2');

		expect(wasOpenedFromSearch('practice-1', 'client-1')).toBe(false);
		expect(wasOpenedFromSearch('practice-1', 'client-2')).toBe(true);
	});

	it('is forgotten on request', () => {
		rememberOpenedFromSearch('practice-1', 'client-1');
		forgetOpenedFromSearch('practice-1');

		expect(wasOpenedFromSearch('practice-1', 'client-1')).toBe(false);
	});

	it('stores an id and an origin and nothing else', () => {
		rememberOpenedFromSearch('practice-1', 'client-1');

		const [value] = storage.items.values().toArray();
		expect(JSON.parse(value!)).toEqual({ origin: 'search', clientId: 'client-1' });
		expect(storage.items.size).toBe(1);
	});

	it('reads a value it did not write as no origin', () => {
		storage.setItem('doula-cloud:client-origin:practice-1', '{"origin":"other","clientId":"client-1"}');
		expect(wasOpenedFromSearch('practice-1', 'client-1')).toBe(false);

		storage.setItem('doula-cloud:client-origin:practice-1', 'not json');
		expect(wasOpenedFromSearch('practice-1', 'client-1')).toBe(false);
	});

	it('carries on, saying "not from the search", when the browser refuses storage', () => {
		vi.stubGlobal('sessionStorage', { getItem: refusing, setItem: refusing, removeItem: refusing });

		expect(() => rememberOpenedFromSearch('practice-1', 'client-1')).not.toThrow();
		expect(wasOpenedFromSearch('practice-1', 'client-1')).toBe(false);
		expect(() => forgetOpenedFromSearch('practice-1')).not.toThrow();
	});
});
