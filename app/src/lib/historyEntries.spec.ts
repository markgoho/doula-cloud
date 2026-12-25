import { describe, expect, it } from 'vitest';
import { historyEntries } from './historyEntries.js';

describe('historyEntries', () => {
	it('puts who and the clock in the zone given, and keeps two events of one instant apart', () => {
		const event = { at: '2024-11-19T14:31:00Z', icon: 'receipt' as const, title: 'Invoice paid', who: 'Renata Alvarez' };

		const [first, second] = historyEntries([event, event], 'America/New_York');

		expect(first).toMatchObject({ at: event.at, icon: 'receipt', title: 'Invoice paid', meta: 'Renata Alvarez, 9:31am' });
		expect(first?.id).not.toBe(second?.id);
	});
});
