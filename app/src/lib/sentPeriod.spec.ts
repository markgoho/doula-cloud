import { describe, expect, it } from 'vitest';
import { sentPeriodWords } from './sentPeriod.js';

describe('sentPeriodWords', () => {
	it.each([
		[{ from: '2026-10-01', to: '2026-10-31' }, 'in October 2026'],
		[{ from: '2026-02-01', to: '2026-02-28' }, 'in February 2026'],
		[{ from: '2026-01-01', to: '2026-12-31' }, 'in 2026'],
		[{ from: '2026-10-03', to: '2026-10-17' }, 'Oct 3 to Oct 17, 2026'],
		[{ from: '2026-10-03', to: '2026-10-03' }, 'on Oct 3, 2026'],
		[{ from: '2026-12-28', to: '2027-01-03' }, 'Dec 28, 2026 to Jan 3, 2027'],
		[{ from: '2026-10-01', to: '2026-11-30' }, 'Oct 1 to Nov 30, 2026']
	])('says %j as "%s"', (days, words) => {
		expect(sentPeriodWords(days)).toBe(words);
	});
});
