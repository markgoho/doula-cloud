import { describe, expect, it } from 'vitest';
import type { ClientSearchMatch } from '#lib/client.js';
import { addedMoreLine, careLine, matchedLine, moreLine } from './searchResult.js';

const eastern = 'America/New_York';

function match(overrides: Partial<ClientSearchMatch> = {}): ClientSearchMatch {
	return {
		id: 'client-1',
		givenName: 'Camille',
		familyName: 'Boyd',
		preferredName: 'Millie',
		createdAt: '2024-09-12T15:00:00Z',
		engagements: [],
		matched: ['name'],
		...overrides
	};
}

const two = [
	{ engagementId: 'e1', kind: 'birth', status: 'completed', createdAt: '2024-09-12T15:00:00Z' },
	{ engagementId: 'e2', kind: 'postpartum', status: 'completed', createdAt: '2024-10-12T15:00:00Z' }
];

function completedPostpartum(doulaNames: string[]) {
	return { kind: 'postpartum', state: 'completed', endedAt: '2025-08-20T15:00:00Z', doulaNames };
}

describe('matchedLine', () => {
	it.each([
		[{ matched: ['name'] }, 'Matched the name Millie Boyd'],
		[{ matched: ['phone'] }, 'Matched the phone number'],
		[{ matched: ['name', 'dateOfBirth'] }, 'Matched the name Millie Boyd and date of birth'],
		[
			{ matched: ['name', 'email', 'phone'] },
			'Matched the name Millie Boyd, email address and phone number'
		],
		[{ matched: ['name'], matchedLegalName: true }, 'Matched the name Camille Boyd'],
		[{ matched: [], partialName: true }, 'Matched part of the name'],
		[{ matched: ['phone'], partialName: true }, 'Matched part of the name and phone number'],
		[{ matched: [] }, 'Matched what was typed']
	] as [Partial<ClientSearchMatch>, string][])('says %j in words', (overrides, words) => {
		expect(matchedLine(match(overrides))).toBe(words);
	});

	it('names the name even when the title already is it', () => {
		expect(matchedLine(match({ preferredName: '', matchedLegalName: true }))).toBe('Matched the name Camille Boyd');
	});

	it('names an ended care line\'s Doula beside its Clients of one name', () => {
		const ended = { kind: 'postpartum', state: 'completed', endedAt: '2025-09-20T15:00:00Z', doulaNames: ['Rowan Petrosyan'] };
		const two = [
			{ engagementId: 'e1', kind: 'birth', status: 'completed', createdAt: '2025-05-12T15:00:00Z' },
			{ engagementId: 'e2', kind: 'postpartum', status: 'completed', createdAt: '2025-07-12T15:00:00Z' }
		];
		expect(careLine(match({ createdAt: '2025-05-12T15:00:00Z', engagements: two, latestCare: ended }), eastern)).toBe(
			'Client since May 2025 · 2 pieces of care, last: postpartum with Rowan Petrosyan, ended Sep 2025'
		);
	});
});

describe('careLine', () => {
	const birth = { kind: 'birth', state: 'active', doulaNames: ['Priya Raman'] };

	it('says no care yet when there is none', () => {
		expect(careLine(match(), eastern)).toBe('Client since Sep 2024 · No care yet');
	});

	it('says care that is active with its Doula', () => {
		const one = [{ engagementId: 'e1', kind: 'birth', status: 'active', createdAt: '2024-09-12T15:00:00Z' }];
		expect(careLine(match({ engagements: one, latestCare: birth }), eastern)).toBe(
			'Client since Sep 2024 · Birth care is active with Priya Raman'
		);
	});

	it('names no Doula when nobody is on it', () => {
		expect(careLine(match({ latestCare: { ...birth, doulaNames: [] } }), eastern)).toBe(
			'Client since Sep 2024 · Birth care is active'
		);
	});

	it('says the last care and when it ended', () => {
		const ended = { kind: 'postpartum', state: 'completed', endedAt: '2025-08-20T15:00:00Z', doulaNames: ['Bethany Kroll', 'Dee Lane'] };
		expect(careLine(match({ latestCare: ended }), eastern)).toBe(
			'Client since Sep 2024 · Last care: postpartum with Bethany Kroll and Dee Lane, ended Aug 2025'
		);
	});

	it('says ended with no month when the ledger holds no day', () => {
		const ended = { kind: 'birth', state: 'completed', doulaNames: ['Priya Raman'] };
		expect(careLine(match({ latestCare: ended }), eastern)).toBe(
			'Client since Sep 2024 · Last care: birth with Priya Raman, ended'
		);
	});

	it('counts the pieces of care where there are two or more', () => {
		const ended = completedPostpartum(['Bethany Kroll']);
		expect(careLine(match({ engagements: two, latestCare: ended }), eastern)).toBe(
			'Client since Sep 2024 · 2 pieces of care, last: postpartum with Bethany Kroll, ended Aug 2025'
		);
		expect(careLine(match({ engagements: two, latestCare: birth }), eastern)).toBe(
			'Client since Sep 2024 · 2 pieces of care, birth care is active with Priya Raman'
		);
	});

	it('says work asked for and waiting, where the Client has no care yet', () => {
		expect(careLine(match({ waitingRequestKinds: ['birth', 'postpartum'] }), eastern)).toBe(
			'Client since Sep 2024 · Birth and postpartum asked for, waiting for approval'
		);
	});

	it('lists the kinds asked for birth first, whatever order they came in', () => {
		expect(careLine(match({ waitingRequestKinds: ['postpartum', 'birth'] }), eastern)).toBe(
			'Client since Sep 2024 · Birth and postpartum asked for, waiting for approval'
		);
	});

	it('names the phase the care is in with the words the record header uses', () => {
		const one = [{ engagementId: 'e1', kind: 'birth', status: 'intake', createdAt: '2024-09-12T15:00:00Z' }];
		expect(careLine(match({ engagements: one, latestCare: { ...birth, state: 'intake' } }), eastern)).toBe(
			'Client since Sep 2024 · Birth care is in intake with Priya Raman'
		);
	});

	it('says work asked for after the care she has', () => {
		const one = [{ engagementId: 'e1', kind: 'birth', status: 'active', createdAt: '2024-09-12T15:00:00Z' }];
		expect(careLine(match({ engagements: one, latestCare: birth, waitingRequestKinds: ['postpartum'] }), eastern)).toBe(
			'Client since Sep 2024 · Birth care is active with Priya Raman · Postpartum asked for, waiting for approval'
		);
	});

	it('names every Doula of every piece of care, once, when there are two or more', () => {
		const ended = completedPostpartum(['Kimiko Nakashima']);
		expect(
			careLine(
				match({ engagements: two, latestCare: ended, careDoulaNames: ['Kimiko Nakashima', 'Rowan Petrosyan'] }),
				eastern
			)
		).toBe('Client since Sep 2024 · 2 pieces of care, last: postpartum, ended Aug 2025 · Doulas: Kimiko Nakashima, Rowan Petrosyan');
		expect(
			careLine(match({ engagements: two, latestCare: birth, careDoulaNames: ['A', 'B', 'C', 'D', 'E'] }), eastern)
		).toBe('Client since Sep 2024 · 2 pieces of care, birth care is active · Doulas: A, B, C and 2 more');
		expect(careLine(match({ engagements: two, latestCare: birth, careDoulaNames: ['A'] }), eastern)).toBe(
			'Client since Sep 2024 · 2 pieces of care, birth care is active · Doula: A'
		);
	});

	it('says an erased record was erased, and nothing else of it', () => {
		expect(careLine(match({ erasedAt: '2026-12-02T15:00:00Z', latestCare: birth }), eastern)).toBe('Erased Dec 2, 2026');
	});
});

describe('addedMoreLine', () => {
	it('says how many more were shown', () => {
		expect(addedMoreLine(20)).toBe('20 more Clients shown.');
		expect(addedMoreLine(1)).toBe('1 more Client shown.');
	});
});

describe('moreLine', () => {
	it('says how many more match, and what narrows them', () => {
		expect(moreLine(12)).toBe('12 more Clients match. Add a date of birth or a phone number to narrow it.');
		expect(moreLine(1)).toBe('1 more Client matches. Add a date of birth or a phone number to narrow it.');
	});
});
