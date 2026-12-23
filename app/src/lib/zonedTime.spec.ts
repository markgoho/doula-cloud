import { afterEach, describe, expect, it, vi } from 'vitest';
import { dayIn, instantFromWall, partsIn, readerTimeZone, startOfDayIn, zoneName, zoneNote, areZonesApart } from './zonedTime.js';

const EASTERN = 'America/New_York';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('readerTimeZone', () => {
	it('is the zone the runtime reports', () => {
		expect(readerTimeZone()).toBe(new Intl.DateTimeFormat().resolvedOptions().timeZone);
	});
});

describe('partsIn', () => {
	it('reads the wall clock of an instant in the named zone', () => {
		const instant = new Date('2026-11-14T04:30:00Z');
		expect(partsIn(instant, EASTERN)).toEqual({ weekday: 'Fri', month: 'Nov', day: 13, year: 2026, hour: 23, minute: 30, second: 0 });
		expect(partsIn(instant, 'Asia/Tokyo')).toEqual({ weekday: 'Sat', month: 'Nov', day: 14, year: 2026, hour: 13, minute: 30, second: 0 });
	});

	it('reads midnight as hour 0, never 24', () => {
		expect(partsIn(new Date('2026-11-13T05:00:00Z'), EASTERN).hour).toBe(0);
	});
});

describe('dayIn', () => {
	it('names the calendar day of an instant in the zone, zero-padded', () => {
		expect(dayIn(new Date('2026-09-07T03:30:00Z'), EASTERN)).toBe('2026-09-06');
		expect(dayIn(new Date('2026-09-07T03:30:00Z'), 'Asia/Tokyo')).toBe('2026-09-07');
	});

	// The same instants as TestDayOf in api/internal/practicetimezone.
	it.each([
		['2027-03-14T04:30:00Z', EASTERN, '2027-03-13'],
		['2027-03-14T05:00:00Z', EASTERN, '2027-03-14'],
		['2027-03-15T03:59:59Z', EASTERN, '2027-03-14'],
		['2027-03-15T04:00:00Z', EASTERN, '2027-03-15'],
		['2027-11-07T03:59:59Z', EASTERN, '2027-11-06'],
		['2027-11-07T04:30:00Z', EASTERN, '2027-11-07'],
		['2027-11-08T04:30:00Z', EASTERN, '2027-11-07'],
		['2027-11-08T05:00:00Z', EASTERN, '2027-11-08'],
		['2027-03-14T10:00:00Z', 'Pacific/Kiritimati', '2027-03-15'],
		['2027-03-14T09:59:59Z', 'Pacific/Kiritimati', '2027-03-14'],
		['2027-03-14T10:59:59Z', 'Pacific/Pago_Pago', '2027-03-13']
	])('reads %s in %s as %s', (instant, zone, day) => {
		expect(dayIn(new Date(instant), zone)).toBe(day);
	});
});

describe('startOfDayIn', () => {
	it.each([
		['a plain day in New York', '2026-09-12', EASTERN, '2026-09-12T04:00:00.000Z'],
		['the 25-hour fall-back day starts in EDT', '2026-11-01', EASTERN, '2026-11-01T04:00:00.000Z'],
		['the day after it starts in EST', '2026-11-02', EASTERN, '2026-11-02T05:00:00.000Z'],
		['the 23-hour spring-forward day starts in EST', '2026-03-08', EASTERN, '2026-03-08T05:00:00.000Z'],
		['the day after it starts in EDT', '2026-03-09', EASTERN, '2026-03-09T04:00:00.000Z'],
		['a zone east of UTC with no daylight saving', '2026-09-12', 'Asia/Tokyo', '2026-09-11T15:00:00.000Z'],
		['Berlin the day clocks go forward', '2026-03-29', 'Europe/Berlin', '2026-03-28T23:00:00.000Z'],
		['Berlin the day clocks go back', '2026-10-25', 'Europe/Berlin', '2026-10-24T22:00:00.000Z'],
		['Auckland the day clocks go forward', '2026-09-27', 'Pacific/Auckland', '2026-09-26T12:00:00.000Z']
	])('finds %s', (_name, day, zone, want) => {
		expect(startOfDayIn(day, zone).toISOString()).toBe(want);
	});

	it('is the first instant of its day and the last of the day before', () => {
		const start = startOfDayIn('2026-11-01', EASTERN);
		expect(dayIn(start, EASTERN)).toBe('2026-11-01');
		const before = new Date(start.getTime() - 1);
		expect(dayIn(before, EASTERN)).toBe('2026-10-31');
	});
});

describe('zoneName and areZonesApart', () => {
	const winter = new Date('2026-11-13T15:00:00Z');
	const summer = new Date('2026-07-13T15:00:00Z');

	it('says the zone as a person does', () => {
		expect(zoneName(EASTERN, winter)).toBe('Eastern Time');
		expect(zoneName(EASTERN, summer)).toBe('Eastern Time');
	});

	it('falls back to the IANA name when the runtime has none', () => {
		vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockReturnValue([{ type: 'literal', value: ' ' }]);
		expect(zoneName('Asia/Tokyo', winter)).toBe('Asia/Tokyo');
	});

	it('differs by offset or by name, and not between two names for one clock', () => {
		expect(areZonesApart(EASTERN, EASTERN, winter)).toBe(false);
		expect(areZonesApart(EASTERN, 'America/Toronto', winter)).toBe(false);
		expect(areZonesApart(EASTERN, 'America/Denver', winter)).toBe(true);
		expect(areZonesApart(EASTERN, 'Asia/Tokyo', summer)).toBe(true);
	});

	it('differs by name when the offsets agree', () => {
		expect(areZonesApart('Europe/London', 'Africa/Abidjan', winter)).toBe(true);
	});
});

describe('zoneNote', () => {
	const now = new Date('2026-11-13T15:00:00Z');

	it('says nothing to a reader in the Practice’s zone, or in another name for its clock', () => {
		expect(zoneNote(EASTERN, EASTERN, now)).toBeUndefined();
		expect(zoneNote(EASTERN, 'America/Toronto', now)).toBeUndefined();
	});

	it('names the Practice’s zone to a reader in another, in words', () => {
		const note = "Times are in this Practice's time zone, Eastern Time.";
		expect(zoneNote(EASTERN, 'America/Denver', now)).toBe(note);
		expect(zoneNote(EASTERN, 'Asia/Tokyo', now)).toBe(note);
	});
});

describe('instantFromWall', () => {
	it('reads a wall clock in the zone given, whatever zone the reader is in', () => {
		expect(instantFromWall('2026-11-13T14:00', EASTERN).toISOString()).toBe('2026-11-13T19:00:00.000Z');
		expect(instantFromWall('2026-07-13T14:00', EASTERN).toISOString()).toBe('2026-07-13T18:00:00.000Z');
		expect(instantFromWall('2026-11-13T14:00', 'Asia/Tokyo').toISOString()).toBe('2026-11-13T05:00:00.000Z');
	});

	it('is the inverse of partsIn at the minute', () => {
		const at = instantFromWall('2026-11-13T14:35', EASTERN);
		expect(partsIn(at, EASTERN)).toMatchObject({ day: 13, hour: 14, minute: 35 });
	});

	it('reads a wall time the spring-forward day skips as the hour after it', () => {
		// 2026-03-08, 2:00 to 3:00 does not exist in New York.
		expect(instantFromWall('2026-03-08T02:30', EASTERN).toISOString()).toBe('2026-03-08T07:30:00.000Z');
		expect(partsIn(instantFromWall('2026-03-08T02:30', EASTERN), EASTERN)).toMatchObject({ hour: 3, minute: 30 });
	});

	it('reads the hour the fall-back day repeats as its first pass', () => {
		// 2026-11-01, 1:00 to 2:00 happens twice in New York; the first is still EDT.
		expect(instantFromWall('2026-11-01T01:30', EASTERN).toISOString()).toBe('2026-11-01T05:30:00.000Z');
	});

	it('reads the hours either side of each change as ordinary', () => {
		expect(instantFromWall('2026-03-08T01:59', EASTERN).toISOString()).toBe('2026-03-08T06:59:00.000Z');
		expect(instantFromWall('2026-03-08T03:00', EASTERN).toISOString()).toBe('2026-03-08T07:00:00.000Z');
		expect(instantFromWall('2026-11-01T02:00', EASTERN).toISOString()).toBe('2026-11-01T07:00:00.000Z');
	});

	it('is an Invalid Date for an empty or half-typed value, as new Date would give', () => {
		expect(Number.isNaN(instantFromWall('', EASTERN).getTime())).toBe(true);
		expect(Number.isNaN(instantFromWall('2026-11-13T', EASTERN).getTime())).toBe(true);
	});
});
