import { describe, expect, it } from 'vitest';
import { endAfterMove, endInstantOn, isEndNextDay, instantOn, whenInWords } from './visitWhen.js';

const ZONE = 'America/New_York';

describe('a planned end (#3935)', () => {
	it('is the next day when its clock is at or before the start', () => {
		expect(isEndNextDay('22:00', '06:00')).toBe(true);
		expect(isEndNextDay('09:00', '09:00')).toBe(true);
		expect(isEndNextDay('09:00', '11:00')).toBe(false);
		expect(isEndNextDay('', '06:00')).toBe(false);
		expect(isEndNextDay('22:00', '')).toBe(false);
	});

	it('is nothing where no end was given', () => {
		expect(endInstantOn('2027-06-05', '09:00', '', ZONE)).toBeUndefined();
		expect(endInstantOn('2027-06-05', '09:00', '11:00', ZONE)).toBe('2027-06-05T15:00:00.000Z');
	});

	it.each([
		['the clocks go forward', '2027-03-13', 7],
		['the clocks go back', '2027-11-06', 9],
		['nothing changes', '2027-06-05', 8]
	])('keeps 10pm to 6am on the night %s', (_night, day, hours) => {
		const end = Date.parse(endInstantOn(day, '22:00', '06:00', ZONE)!);

		expect((end - Date.parse(instantOn(day, '22:00', ZONE))) / 3_600_000).toBe(hours);
	});

	it('keeps its length on the clock when the start moves', () => {
		expect(endAfterMove('13:00', '16:30', '15:00')).toBe('18:30');
		expect(endAfterMove('22:00', '20:00', '06:00')).toBe('04:00');
		expect(endAfterMove('09:00', '22:00', '11:00')).toBe('00:00');
	});

	it('says the day it ends when that is the next one', () => {
		expect(whenInWords('2026-12-17', '22:00', '06:00')).toBe('Thursday, December 17 to Friday');
		expect(whenInWords('2026-12-17', '13:00', '15:00')).toBe('Thursday, December 17');
		expect(whenInWords('0002-12-17', '13:00', '')).toBe('');
		expect(whenInWords('', '', '')).toBe('');
	});
});
