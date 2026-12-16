import { describe, expect, it } from 'vitest';
import { type NavStorage, isNavFolded, rememberNavFolded } from './navFolded.js';

function memoryStorage(): NavStorage {
	const values = new Map<string, string>();
	return {
		getItem: (key) => values.get(key),
		setItem: (key, value) => {
			values.set(key, value);
		}
	};
}

function throwingStorage(): NavStorage {
	throw new Error('Storage is blocked');
}

describe('navFolded', () => {
	it('remembers a folded nav and reads it back', () => {
		const storage = memoryStorage();
		rememberNavFolded(true, () => storage);
		expect(isNavFolded(() => storage)).toBe(true);
	});

	it('remembers an open nav after a folded one', () => {
		const storage = memoryStorage();
		rememberNavFolded(true, () => storage);
		rememberNavFolded(false, () => storage);
		expect(isNavFolded(() => storage)).toBe(false);
	});

	it('is open on a device that has chosen nothing', () => {
		expect(isNavFolded(() => memoryStorage())).toBe(false);
	});

	it('is open, and does not throw, where storage is blocked', () => {
		expect(isNavFolded(throwingStorage)).toBe(false);
		expect(() => rememberNavFolded(true, throwingStorage)).not.toThrow();
	});
});
