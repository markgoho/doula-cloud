import { describe, expect, it } from 'vitest';
import { ENTER_DAY, ENTER_TIME, instantOn, optionalWhenErrors, whenErrors } from './visitWhen.js';

const ids = { day: 'day', time: 'time' };

describe('whenErrors', () => {
	it('asks for whatever is missing, day first', () => {
		expect(whenErrors('', '', ids)).toEqual([
			{ message: ENTER_DAY, targetId: 'day' },
			{ message: ENTER_TIME, targetId: 'time' }
		]);
		expect(whenErrors('2026-12-17', '', ids)).toEqual([{ message: ENTER_TIME, targetId: 'time' }]);
		expect(whenErrors('2026-12-17', '14:30', ids)).toEqual([]);
	});
});

describe('optionalWhenErrors', () => {
	it('takes both or neither, and asks for the one left out', () => {
		expect(optionalWhenErrors('', '', ids)).toEqual([]);
		expect(optionalWhenErrors('2026-12-17', '14:30', ids)).toEqual([]);
		expect(optionalWhenErrors('2026-12-17', '', ids)).toEqual([{ message: ENTER_TIME, targetId: 'time' }]);
		expect(optionalWhenErrors('', '14:30', ids)).toEqual([{ message: ENTER_DAY, targetId: 'day' }]);
	});
});

describe('instantOn', () => {
	it("reads the day and time on the Practice's clock, not the reader's", () => {
		expect(instantOn('2026-12-17', '14:30', 'America/New_York')).toBe('2026-12-17T19:30:00.000Z');
		expect(instantOn('2026-07-17', '14:30', 'America/Los_Angeles')).toBe('2026-07-17T21:30:00.000Z');
	});
});
