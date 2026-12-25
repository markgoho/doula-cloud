import { afterEach, describe, expect, it, vi } from 'vitest';
import { stampText } from './stamp.js';

afterEach(() => {
	vi.useRealTimers();
});

describe('stampText', () => {
	it.each([
		['2026-12-10', 'Aug 12 by Renata Alvarez'],
		['2027-01-10', 'Aug 12, 2026 by Renata Alvarez']
	])('reads the day, then who, with the year only when it is not this one (%s)', (today, said) => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(`${today}T15:00:00Z`));

		expect(stampText({ at: '2026-08-12T15:00:00Z', by: 'Renata Alvarez' }, 'America/New_York')).toBe(said);
	});
});
