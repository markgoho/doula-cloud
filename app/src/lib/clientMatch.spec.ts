import { describe, expect, it } from 'vitest';
import type { ClientEngagementSummary } from './bff.generated.js';
import { matchHistory, matchedOn } from './clientMatch.js';

const ADDED = '2024-03-04T15:00:00Z';

const ON_FILE = {
	givenName: 'Camille',
	familyName: 'Boyd',
	dateOfBirth: '1991-02-03',
	email: 'camille@example.com',
	phone: '+15855550144'
};
const NOTHING = { givenName: 'Rosa', familyName: '', dateOfBirth: '', email: '', phone: '' };

describe('matchedOn', () => {
	it('names every key typed as the record holds it', () => {
		expect(matchedOn({ ...ON_FILE, email: ' Camille@Example.com ', phone: '(585) 555-0144' }, ON_FILE)).toBe(
			'name, date of birth, email address and phone number'
		);
	});

	it('names a phone number typed without its country code', () => {
		expect(matchedOn({ ...NOTHING, phone: '585 555 0144' }, ON_FILE)).toBe('phone number');
	});

	it('does not call a given name alone a name match', () => {
		expect(matchedOn({ ...NOTHING, givenName: 'Camille' }, ON_FILE)).toBe('');
	});

	it('does not call one shared given name a name match when the family names differ', () => {
		expect(matchedOn({ ...NOTHING, givenName: 'Camille', familyName: 'Reyes' }, ON_FILE)).toBe('');
	});

	it('names nothing when the record holds none of what was typed', () => {
		expect(matchedOn({ ...NOTHING, familyName: 'Boyd' }, { ...NOTHING, givenName: 'Ada', familyName: 'Boyd' })).toBe('');
	});
});

function engagement(status: ClientEngagementSummary['status'], endedAt?: string): ClientEngagementSummary {
	return {
		engagementId: `e-${status}-${endedAt ?? 'none'}`,
		kind: 'birth',
		status,
		createdAt: '2025-01-10T12:00:00Z',
		...(endedAt && { endedAt })
	};
}

describe('matchHistory', () => {
	it('says when a Client with no Engagement was added, and that there is none yet', () => {
		expect(matchHistory({ createdAt: ADDED, engagements: [] }, 'America/New_York')).toBe('Added Mar 4, 2024 · No work started yet');
	});

	it('says one Engagement is under way as care', () => {
		expect(matchHistory({ createdAt: ADDED, engagements: [engagement('active')] }, 'America/New_York')).toBe(
			'Added Mar 4, 2024 · Birth · care under way'
		);
	});

	it('counts the pieces of care under way among several', () => {
		expect(
			matchHistory({
				createdAt: ADDED,
				engagements: [engagement('completed', '2025-06-01T12:00:00Z'), engagement('intake')]
			}, 'America/New_York')
		).toBe('Added Mar 4, 2024 · Birth, Birth · 1 piece of care under way');
		expect(
			matchHistory({ createdAt: ADDED, engagements: [engagement('active'), engagement('intake')] }, 'America/New_York')
		).toBe('Added Mar 4, 2024 · Birth, Birth · 2 pieces of care under way');
	});

	it('ends the line with the Doulas, as a Find a Client result does, and with nothing where there are none', () => {
		const care = { createdAt: ADDED, engagements: [engagement('active')] };
		expect(matchHistory({ ...care, careDoulaNames: ['A', 'B', 'C', 'D', 'E'] }, 'America/New_York')).toBe(
			'Added Mar 4, 2024 · Birth · care under way · Doulas: A, B, C and 2 more'
		);
		expect(matchHistory({ ...care, careDoulaNames: ['A'] }, 'America/New_York')).toBe('Added Mar 4, 2024 · Birth · care under way · Doula: A');
		expect(matchHistory({ ...care, careDoulaNames: [] },'America/New_York')).toBe('Added Mar 4, 2024 · Birth · care under way');
	});

	it('says when one ended Engagement ended', () => {
		expect(
			matchHistory({ createdAt: ADDED, engagements: [engagement('completed', '2026-06-12T12:00:00Z')] }, 'America/New_York')
		).toBe('Added Mar 4, 2024 · Birth · ended Jun 12, 2026');
	});

	it('names the latest end among several, compared as instants rather than text', () => {
		expect(
			matchHistory({
				createdAt: ADDED,
				engagements: [
					// Noon UTC on the 15th, though its text sorts before the
					// next one, which is noon UTC on the 14th.
					engagement('completed', '2026-06-15T00:00:00-12:00'),
					engagement('completed', '2026-06-15T02:00:00+14:00'),
					engagement('completed')
				]
			}, 'America/New_York')
		).toBe('Added Mar 4, 2024 · Birth, Birth, Birth · most recent ended Jun 15, 2026');
	});

	it('says an ended Engagement ended without guessing a date the ledger does not hold', () => {
		expect(matchHistory({ createdAt: ADDED, engagements: [engagement('completed')] }, 'America/New_York')).toBe(
			'Added Mar 4, 2024 · Birth · ended'
		);
		expect(
			matchHistory({ createdAt: ADDED, engagements: [engagement('completed'), engagement('completed')] }, 'America/New_York')
		).toBe('Added Mar 4, 2024 · Birth, Birth · all ended');
	});
});
