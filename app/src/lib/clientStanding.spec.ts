import { describe, expect, it } from 'vitest';
import type { ClientstandingStanding } from './bff.generated.js';
import { isErased, isLive } from './clientStanding.js';

describe('the standing questions', () => {
	it.each<[ClientstandingStanding, boolean, boolean]>([
		['live', true, false],
		['merged', false, false],
		['erased', false, true],
		['merged_then_erased', false, true]
	])('answers %s as live %s, erased %s', (standing, live, erased) => {
		expect(isLive({ standing })).toBe(live);
		expect(isErased({ standing })).toBe(erased);
	});

	it('answers a record not yet read as none of them', () => {
		expect(isLive(undefined)).toBe(false);
		expect(isErased(undefined)).toBe(false);
	});
});
