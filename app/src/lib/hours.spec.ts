import { describe, expect, it, vi } from 'vitest';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import { balanceLine, balanceWords, hoursKindLabel, joinLength, lengthWords, loadHours, loadPortalHours, saveVisitHoursKind, splitLength, usedWords, type HoursBalance } from './hours.js';
import { hueOfPerson } from './personHue.js';
import { pictureAddress } from './personPictures.svelte.js';
import { jsonResponse } from './testResponse.js';

const reference = { practiceId: 'practice-1', engagementId: 'engagement-1' };
const left: HoursBalance = { kind: 'any', boughtMinutes: 1200, usedMinutes: 630, leftMinutes: 570, overMinutes: 0 };
const over: HoursBalance = { kind: 'overnight', boughtMinutes: 1440, usedMinutes: 1560, leftMinutes: 0, overMinutes: 120 };

describe('a length in hours and minutes', () => {
	it.each([
		['', '', {}],
		[' ', ' ', {}],
		['8', '', { minutes: 480 }],
		['9.5', '', { minutes: 570 }],
		['', '45', { minutes: 45 }],
		['', '90', { minutes: 90 }],
		['1', '35', { minutes: 95 }],
		[' 0 ', ' 1 ', { minutes: 1 }],
		['72', '0', { minutes: 4320 }],
		['72', '1', { invalid: true }],
		['0', '', { invalid: true }],
		['0', '0', { invalid: true }],
		['2.1', '', { invalid: true }],
		['-1', '90', { invalid: true }],
		['1', '30.5', { invalid: true }],
		['half', '', { invalid: true }]
	])('reads %j hours and %j minutes', (hours, minutes, expected) => {
		expect(joinLength({ hours, minutes })).toEqual(expected);
	});

	it.each([
		[undefined, { hours: '', minutes: '' }],
		[45, { hours: '', minutes: '45' }],
		[600, { hours: '10', minutes: '' }],
		[95, { hours: '1', minutes: '35' }]
	])('puts %s minutes in its two boxes', (minutes, parts) => {
		expect(splitLength(minutes)).toEqual(parts);
	});
});

describe('the words for hours', () => {
	it.each([
		[0, '0 hours'],
		[1, '1 minute'],
		[40, '40 minutes'],
		[60, '1 hour'],
		[570, '9.5 hours'],
		[61, '1 hour 1 minute'],
		[500, '8 hours 20 minutes']
	])('says %d minutes as %s', (minutes, words) => {
		expect(lengthWords(minutes)).toBe(words);
	});

	it('names a kind, and an overnight Visit alone', () => {
		expect([hoursKindLabel('daytime'), hoursKindLabel('overnight')]).toEqual(['Daytime', 'Overnight']);
		expect([usedWords(480, 'overnight'), usedWords(240, 'daytime')]).toEqual(['8 hours overnight', '4 hours']);
	});

	it('says what is left, unused or over', () => {
		expect(balanceWords(left)).toEqual({ amount: '9.5 hours', word: 'left' });
		expect(balanceLine(left, 'unused')).toBe('9.5 hours unused');
		expect(balanceLine(over)).toBe('Overnight: 2 hours over');
	});
});

describe('the hours reads', () => {
	it('reads an Engagement', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ balances: [left] }));

		await expect(loadHours(fetcher, reference)).resolves.toEqual({ balances: [left] });
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/engagement-1/hours');
	});

	it('reads a Client\'s own and keeps the pictures and colors', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ balances: [left], ended: false, visits: [{ visitId: 'v', minutes: 60, kind: 'daytime', doulaName: 'Priya Raman', doulaPicture: 'picture-9', doulaColor: 'plum' }] }));

		await loadPortalHours(fetcher, 'engagement-1');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/hours');
		expect(pictureAddress('picture-9')).toBeDefined();
		expect(hueOfPerson('Priya Raman')).toBe('plum');
	});

	it('sends the kind a Visit counts as', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await saveVisitHoursKind(fetcher, reference, 'visit-1', 'overnight');

		const [path, init] = defined(sentRequests(fetcher)[0]);
		expect([init?.method, path]).toEqual(['PUT', '/api/practices/practice-1/engagements/engagement-1/visits/visit-1/hours-kind']);
		expect(sentJson(init)).toEqual({ kind: 'overnight' });
	});

	it('throws a refusal', async () => {
		const refused = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse('nope', 403)));

		await expect(loadHours(refused, reference)).rejects.toThrow('nope');
		await expect(loadPortalHours(refused, 'engagement-1')).rejects.toThrow('nope');
		await expect(saveVisitHoursKind(refused, reference, 'visit-1', 'daytime')).rejects.toThrow('nope');
	});
});
