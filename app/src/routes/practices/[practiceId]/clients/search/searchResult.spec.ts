import { describe, expect, it } from 'vitest';
import type { ClientSearchMatch } from '#lib/client.js';
import type { ClientLatestCare } from '#lib/bff.generated.js';
import { addedMoreLine, matchFacts, moreLine } from './searchResult.js';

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
		partialName: false,
		matchedLegalName: false,
		...overrides
	};
}

const two: ClientSearchMatch['engagements'] = [
	{ engagementId: 'e1', kind: 'birth', status: 'completed', createdAt: '2024-09-12T15:00:00Z' },
	{ engagementId: 'e2', kind: 'postpartum', status: 'completed', createdAt: '2024-10-12T15:00:00Z' }
];

const valueOf = (facts: { label: string; value: string }[], label: string) => facts.find((fact) => fact.label === label)?.value;
const careOf = (overrides: Partial<ClientSearchMatch>) => valueOf(matchFacts(match(overrides), eastern), 'Care');

describe('matchFacts', () => {
	const birth: ClientLatestCare = { kind: 'birth', state: 'active', doulaNames: ['Priya Raman'] };

	it.each([
		[{ matched: ['name'] }, 'name'],
		[{ matched: ['phone'] }, 'phone number'],
		[{ matched: ['name', 'dateOfBirth'] }, 'name and date of birth'],
		[{ matched: ['name', 'email', 'phone'] }, 'name, email address and phone number'],
		[{ matched: ['name'], matchedLegalName: true }, 'legal name Camille Boyd'],
		[{ matched: [], partialName: true }, 'part of the name'],
		[{ matched: ['phone'], partialName: true }, 'part of the name and phone number'],
		[{ matched: [] }, 'what was typed']
	] as [Partial<ClientSearchMatch>, string][])('says what %j matched', (overrides, words) => {
		const facts = matchFacts(match(overrides), eastern);
		expect(valueOf(facts, 'Matched')).toBe(words);
	});

	it('says since, and that there is no care yet', () => {
		const facts = matchFacts(match(), eastern);
		expect(valueOf(facts, 'Client since')).toBe('Sep 2024');
		expect(valueOf(facts, 'Care')).toBe('None yet');
	});

	it('says active care with its Doula', () => {
		const one: ClientSearchMatch['engagements'] = [{ engagementId: 'e1', kind: 'birth', status: 'active', createdAt: '2024-09-12T15:00:00Z' }];
		const facts = matchFacts(match({ engagements: one, latestCare: birth }), eastern);
		expect(valueOf(facts, 'Care')).toBe('Birth, active');
		expect(valueOf(facts, 'Doula')).toBe('Priya Raman');
	});

	it('says the phase the care is in', () => {
		expect(careOf({ latestCare: { ...birth, state: 'intake' } })).toBe('Birth, in intake');
	});

	it('says ended care and when', () => {
		const ended: ClientLatestCare = { kind: 'postpartum', state: 'completed', endedAt: '2025-08-20T15:00:00Z', doulaNames: ['Bethany Kroll', 'Dee Lane'] };
		const facts = matchFacts(match({ latestCare: ended }), eastern);
		expect(valueOf(facts, 'Care')).toBe('Postpartum, ended Aug 2025');
		expect(valueOf(facts, 'Doulas')).toBe('Bethany Kroll, Dee Lane');
	});

	it('says ended with no month when the ledger holds no day', () => {
		expect(careOf({ latestCare: { kind: 'birth', state: 'completed', doulaNames: [] } })).toBe('Birth, ended');
	});

	it('counts the pieces of care and names every Doula of them, three and a count', () => {
		const facts = matchFacts(match({ engagements: two, latestCare: birth, careDoulaNames: ['A', 'B', 'C', 'D', 'E'] }), eastern);
		expect(valueOf(facts, 'Care')).toBe('2 pieces, last birth, active');
		expect(valueOf(facts, 'Doulas')).toBe('A, B, C and 2 more');
	});

	it('says work waiting for approval, birth first, with no care yet', () => {
		const facts = matchFacts(match({ waitingRequestKinds: ['postpartum', 'birth'] }), eastern);
		expect(valueOf(facts, 'Waiting for approval')).toBe('Birth and Postpartum');
		expect(valueOf(facts, 'Care')).toBeUndefined();
	});

	it('says an erased record was erased, and nothing else of it', () => {
		expect(matchFacts(match({ erasedAt: '2026-12-02T15:00:00Z', latestCare: birth }), eastern)).toEqual([
			{ label: 'Erased', value: 'Dec 2, 2026' }
		]);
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
