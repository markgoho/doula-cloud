import { describe, expect, it } from 'vitest';
import { blankClientFields, type ClientEditFields, type CollisionMatch } from '#lib/client.js';
import { RefusalError } from '#lib/formErrors.js';
import { matchedFacts } from './matchedFacts.js';
import type { ClientEngagementSummary } from '#lib/bff.generated.js';
import type { ClientDetail } from '#lib/clientDetail.js';
import { fullName } from '#lib/personName.js';
import { answerPairs, identityOfDetail, identityOfMatch, joinResult, recordWords } from './readableChanges.js';
import { refusedJoin } from './refusedJoin.js';

const blank: ClientEditFields = blankClientFields();

const match: CollisionMatch = {
	...blank,
	id: 'client-2',
	givenName: 'Alma',
	familyName: 'Sutherland',
	wouldSurvive: true,
	createdAt: '2025-10-12T15:00:00Z',
	engagements: []
};

describe('recordWords', () => {
	const zone = 'America/New_York';

	it('tells a record apart by when it was added, its care and the Doulas on it', () => {
		expect(
			recordWords({ name: 'Odette Fairweather', createdAt: '2026-07-10T15:00:00Z', kinds: ['birth'], doulaNames: ['Rowan Petrosyan'] }, zone)
		).toBe('Odette Fairweather, Client since Jul 2026, birth care with Rowan Petrosyan');
	});

	it('lists several kinds of care birth first and several Doulas in a sentence', () => {
		expect(
			recordWords({ name: 'Odette Fairweather', createdAt: '2026-07-10T15:00:00Z', kinds: ['postpartum', 'birth'], doulaNames: ['Rowan Petrosyan', 'Priya Raman'] }, zone)
		).toBe('Odette Fairweather, Client since Jul 2026, birth and postpartum care with Rowan Petrosyan and Priya Raman');
	});

	it('says no care yet, and leaves out a date the record was not served with', () => {
		expect(recordWords({ name: 'Odette Fairweather', kinds: [], doulaNames: [] }, zone)).toBe('Odette Fairweather, no care yet');
	});

	it('leaves out the Doulas when none is served', () => {
		expect(recordWords({ name: 'Odette Fairweather', kinds: ['birth'], doulaNames: [] }, zone)).toBe('Odette Fairweather, birth care');
	});
});

describe('identityOfDetail and identityOfMatch', () => {
	it('reads a record detail with each Doula once', () => {
		const engagement: ClientEngagementSummary = { engagementId: 'e', kind: 'birth', status: 'active', createdAt: '2026-01-01T00:00:00Z' };
		const detail: Pick<ClientDetail, 'givenName' | 'familyName' | 'preferredName' | 'createdAt' | 'engagements'> = {
			...blank,
			createdAt: '2026-07-10T15:00:00Z',
			engagements: [
				{ ...engagement, doulas: [{ name: 'Rowan Petrosyan' }] },
				{ ...engagement, kind: 'postpartum', doulas: [{ name: 'Rowan Petrosyan' }] },
				engagement
			]
		};

		expect(identityOfDetail(detail)).toEqual({
			name: fullName(detail),
			createdAt: '2026-07-10T15:00:00Z',
			kinds: ['birth', 'postpartum', 'birth'],
			doulaNames: ['Rowan Petrosyan']
		});
	});

	it('reads a match with the Doulas it was served, and none for a contractor', () => {
		const withCare: CollisionMatch = {
			...match,
			engagements: [{ engagementId: 'e', kind: 'birth', status: 'active', createdAt: '2026-01-01T00:00:00Z' }],
			careDoulaNames: ['Bethany Kroll']
		};

		expect(identityOfMatch(withCare)).toEqual({ name: 'Alma Sutherland', createdAt: match.createdAt, kinds: ['birth'], doulaNames: ['Bethany Kroll'] });
		expect(identityOfMatch(match).doulaNames).toEqual([]);
	});
});

describe('matchedFacts', () => {
	it('names each typed fact the match already holds, in the way her record draws it', () => {
		const typed = {
			...blank,
			givenName: 'alma',
			familyName: 'SUTHERLAND',
			email: ' Alma@Example.test ',
			phone: '585-555-0176',
			dateOfBirth: '1992-06-18'
		};
		const held = { ...match, email: 'alma@example.test', phone: '+15855550176', dateOfBirth: '1992-06-18' };

		expect(matchedFacts(typed, held)).toEqual([
			'The name you typed, alma SUTHERLAND, is already on this record.',
			'The email address you typed, Alma@Example.test, is already on this record.',
			'The phone number you typed, (585) 555-0176, is already on this record.',
			'The date of birth you typed, Jun 18, 1992, is already on this record, with a name that shares a word.'
		]);
	});

	it('leaves out a date of birth whose names share nothing, and a blank that matches a blank', () => {
		const typed = { ...blank, givenName: 'Bea', familyName: 'Jones', dateOfBirth: '1992-06-18' };

		expect(matchedFacts(typed, { ...match, dateOfBirth: '1992-06-18' })).toEqual([]);
	});

	it('reads a name word from the preferred name too', () => {
		const typed = { ...blank, givenName: 'Bea', familyName: 'Jones', preferredName: 'Alma', dateOfBirth: '1992-06-18' };

		expect(matchedFacts(typed, { ...match, dateOfBirth: '1992-06-18' })).toHaveLength(1);
	});
});

describe('joinResult', () => {
	const kept = { ...blank, givenName: 'Alma', familyName: 'Sutherland', phone: '+15855550142', email: 'alma@example.test' };

	it('keeps the kept value, fills a blank, and says nothing for a fact both leave blank', () => {
		const closed = { ...blank, givenName: 'Alma', preferredName: 'Al', email: 'alma@example.test', dateOfBirth: '1992-06-18' };

		const result = joinResult(kept, closed);

		expect(result.rows).toEqual([
			{ label: 'Given name', value: 'Stays Alma' },
			{ label: 'Family name', value: 'Stays Sutherland' },
			{ label: 'Preferred name', value: 'Not set → Al' },
			{ label: 'Date of birth', value: 'Not set → Jun 18, 1992' },
			{ label: 'Email address', value: 'Stays alma@example.test' },
			{ label: 'Phone number', value: 'Stays (585) 555-0142' }
		]);
		expect(result.hasDropped).toBe(false);
		expect(result.isUnchanged).toBe(false);
	});

	it('keeps the kept value and names the other one as not kept when both have one and they differ', () => {
		const closed = { ...blank, givenName: 'Camille', phone: '585-555-0199', email: 'ALMA@example.test' };

		const result = joinResult(kept, closed);

		expect(result.rows).toEqual([
			{ label: 'Given name', value: 'Stays Alma. Camille on the other record is not kept.' },
			{ label: 'Family name', value: 'Stays Sutherland' },
			{ label: 'Email address', value: 'Stays alma@example.test. ALMA@example.test on the other record is not kept.' },
			{ label: 'Phone number', value: 'Stays (585) 555-0142. (585) 555-0199 on the other record is not kept.' }
		]);
		expect(result.hasDropped).toBe(true);
		expect(result.isUnchanged).toBe(false);
	});

	it('reads a phone number the same whichever way each side typed it', () => {
		const result = joinResult(kept, { ...blank, phone: '(585) 555-0142' });

		expect(result.hasDropped).toBe(false);
		expect(result.isUnchanged).toBe(true);
	});

	it('names the kept record by what it will be called after the join', () => {
		expect(joinResult({ ...blank, givenName: 'Alma' }, { ...blank, givenName: 'Camille', familyName: 'Ruiz' }).name).toBe('Alma Ruiz');
		expect(joinResult({ ...blank, givenName: 'Alma', preferredName: 'Al' }, { ...blank, givenName: 'Camille' }).name).toBe('Al');
	});

	it('words a dropped value the way the caller says, and lists Practice answers after the facts', () => {
		const result = joinResult(kept, { ...blank, phone: '5855550199' }, {
			dropped: (value) => `You typed ${value}. It is not kept.`,
			answers: [
				{ label: 'Pets', kept: ['Dog'], closed: ['Cat'] },
				{ label: 'Allergies', kept: '', closed: 'Nuts' },
				{ label: 'Doula chosen', kept: true, closed: true },
				{ label: 'Photos', kept: false, closed: undefined },
				{ label: 'Empty', kept: '', closed: undefined },
				{ label: 'Number', kept: 4, closed: undefined }
			]
		});

		expect(result.rows.map((row) => row.label)).toEqual([
			'Given name',
			'Family name',
			'Email address',
			'Phone number',
			'Pets',
			'Allergies',
			'Doula chosen',
			'Photos'
		]);
		expect(result.rows.slice(3).map((row) => row.value)).toEqual([
			'Stays (585) 555-0142. You typed (585) 555-0199. It is not kept.',
			'Stays Dog. You typed Cat. It is not kept.',
			'Not set → Nuts',
			'Stays Yes',
			'Stays No'
		]);
	});
});

describe('answerPairs', () => {
	it('pairs each planned question with the answer each record holds', () => {
		expect(
			answerPairs(
				[
					{ fieldId: 'f1', label: 'Pets' },
					{ fieldId: 'f2', label: 'Allergies' }
				],
				[{ fieldId: 'f1', label: 'Pets', type: 'text', value: 'Dog' }],
				[{ fieldId: 'f2', label: 'Allergies', type: 'text', value: 'Nuts' }]
			)
		).toEqual([
			{ label: 'Pets', kept: 'Dog', closed: undefined },
			{ label: 'Allergies', kept: undefined, closed: 'Nuts' }
		]);
	});
});

describe('refusedJoin', () => {
	const refuse = refusedJoin('join the two records');

	it('passes an already built list through', () => {
		const built = [{ message: 'Already said.' }];

		expect(refuse(built)).toBe(built);
	});

	it('keeps a sentence the BFF wrote for a person when it refused', () => {
		expect(refuse(new RefusalError('Decide the pending request first.', undefined, 409))).toEqual([
			{ message: 'Decide the pending request first.' }
		]);
	});

	it('says it could not be done for a server fault, a raw body and anything else', () => {
		const words = [{ message: 'We could not join the two records. Try again.' }];

		expect(refuse(new RefusalError('internal error', undefined, 500))).toEqual(words);
		expect(refuse(new RefusalError('{"a":1}', undefined, 400))).toEqual(words);
		expect(refuse(new Error('boom'))).toEqual(words);
	});
});
