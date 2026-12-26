import { describe, expect, it } from 'vitest';
import type { ClientDetail, RecordActivityEntry, RecordEngagement } from '#lib/clientDetail.js';
import { detail } from './clientRecord.fixture.js';
import { defined } from '#testing/defined.js';
import {
	activityFactLists,
	activityIconFor,
	activityWords,
	callHrefOf,
	careLine,
	careToOpen,
	careUnderWay,
	detailsGiven,
	mailHref,
	mapsHref,
	otherCare,
	owedInAll,
	owedWords,
	pastLine,
	requestRows
} from './clientSections.js';

const zone = 'America/New_York';
const piece = (over: Partial<RecordEngagement>): RecordEngagement => ({
	engagementId: 'e',
	kind: 'birth',
	status: 'active',
	createdAt: '2026-09-12T15:00:00Z',
	doulas: [],
	newMessages: 0,
	...over
});
const entry = (over: Partial<RecordActivityEntry>): RecordActivityEntry => ({
	id: 'a',
	at: '2026-12-01T15:00:00Z',
	event: 'updated',
	actorName: 'Dee',
	actorKind: 'staff',
	...over
});
const record = (over: Partial<ClientDetail>): ClientDetail => ({ ...detail, ...over });

const now = new Date('2026-12-16T15:00:00Z');
const line = (over: Partial<RecordEngagement>) => careLine(piece(over), zone, now);
const ids = (pieces: readonly RecordEngagement[]) => pieces.map((each) => each.engagementId);

describe('which care a Client\'s page is open on', () => {
	const old = piece({ engagementId: 'old', status: 'completed', createdAt: '2024-01-01T00:00:00Z' });
	const older = piece({ engagementId: 'older', status: 'completed', createdAt: '2022-01-01T00:00:00Z' });
	const birth = piece({ engagementId: 'birth', createdAt: '2026-08-01T00:00:00Z' });
	const postpartum = piece({ engagementId: 'postpartum', kind: 'postpartum', status: 'intake', createdAt: '2026-11-01T00:00:00Z' });

	it('is a birth to come, else the newest under way, else the newest there was', () => {
		expect(careToOpen([old, { ...birth, dueDate: '2027-01-29' }, postpartum])?.engagementId).toBe('birth');
		expect(careToOpen([old, birth, postpartum])?.engagementId).toBe('postpartum');
		expect(careToOpen([older, old])?.engagementId).toBe('old');
		expect(careToOpen([])).toBeUndefined();
	});

	it('lists the other care, what is under way first', () => {
		expect(ids(otherCare([older, old, birth, postpartum], 'birth'))).toEqual(['postpartum', 'old', 'older']);
		expect(ids(otherCare([older, birth]))).toEqual(['birth', 'older']);
	});

	it('leaves what is under way to the header while open on ended care', () => {
		expect(ids(otherCare([older, old, birth], 'old'))).toEqual(['older']);
		expect(ids(careUnderWay([older, old, birth, postpartum], 'old'))).toEqual(['postpartum', 'birth']);
		expect(careUnderWay([old, birth], 'birth')).toEqual([]);
	});
});

describe('the line that says where care stands', () => {
	it('says the weeks and the due day, or how the pregnancy ended', () => {
		expect(line({ dueDate: '2027-01-29' })).toMatch(/^\d+ weeks, due Jan 29, 2027$/);
		expect(line({ dueDate: '2028-12-01' })).toBe('Due Dec 1, 2028');
		expect(line({ birthOutcome: 'live_birth', pregnancyEndedOn: '2026-11-20', babies: 2, babiesBornAlive: 1 })).toBe('Born Nov 20, 1 of 2 babies born alive');
		expect(line({ birthOutcome: 'live_birth', pregnancyEndedOn: '2026-11-20', dueDate: '2026-11-25' })).toBe('Born Nov 20');
		expect(line({ birthOutcome: 'loss', pregnancyEndedOn: '2026-12-09' })).toBe('Pregnancy ended Dec 9');
		expect(line({ birthOutcome: 'loss' })).toBe('Pregnancy ended');
		expect(line({ birthOutcome: 'unknown' })).toBe('Not known how the pregnancy ended');
		expect(line({ kind: 'postpartum', status: 'intake', createdAt: '2026-12-14T15:00:00Z' })).toBe('Since Dec 14');
	});
});

describe('what is owed on one piece of care', () => {
	it('is worded, and says nothing to a reader who sees no money', () => {
		expect(owedWords(piece({}), zone)).toBeUndefined();
		expect(owedWords(piece({ owedCents: 0 }), zone)?.value).toBe('Nothing owed');
		expect(owedWords(piece({ owedCents: 5000 }), zone)?.value).toBe('$50.00 owed');
		expect(owedWords(piece({ owedCents: 75_000, owedDueAt: '2026-12-21T15:00:00Z' }), zone)?.value).toBe('$750.00, due Dec 21');
		expect(owedWords(piece({ owedCents: 5000, overdueCents: 5000, oldestOverdueDays: 1 }), zone)).toEqual({ value: '$50.00, 1 day overdue', tone: 'overdue' });
		expect(owedWords(piece({ owedCents: 145_000, overdueCents: 125_000, oldestOverdueDays: 34 }), zone)?.value).toBe('$1,250.00, 34 days overdue');
	});
});

const ended = (over: Partial<RecordEngagement>) =>
	piece({ status: 'completed', createdAt: '2026-07-10T15:00:00Z', endedAt: '2026-11-02T15:00:00Z', ...over });

describe('what is owed in all (#4600)', () => {
	const late = piece({ owedCents: 20_000, overdueCents: 20_000, oldestOverdueDays: 40 });

	it('is said once some of it is late and some is not', () => {
		expect(owedInAll({ owed: { cents: 145_000, overdueCents: 125_000, oldestOverdueDays: 34 }, engagements: [late] })).toEqual([{ label: 'Owed in all', value: '$1,450.00' }]);
	});

	it('adds up the late money of two pieces of care, as the Clients card does', () => {
		expect(owedInAll({ owed: { cents: 40_000, overdueCents: 40_000, oldestOverdueDays: 40 }, engagements: [late, late] })).toEqual([
			{ label: 'Late in all', value: '$400.00, 40 days overdue', tone: 'overdue' }
		]);
	});

	it('says nothing where one piece says it all, nothing is late, or the reader sees no money', () => {
		expect(owedInAll({ owed: { cents: 20_000, overdueCents: 20_000, oldestOverdueDays: 40 }, engagements: [late] })).toEqual([]);
		expect(owedInAll({ owed: { cents: 20_000, overdueCents: 0, oldestOverdueDays: 0 }, engagements: [piece({ owedCents: 20_000 })] })).toEqual([]);
		expect(owedInAll({ engagements: [piece({})] })).toEqual([]);
	});
});

describe('a past piece of care', () => {
	it('says the months it ran, across a year where it crossed one', () => {
		expect(pastLine(ended({}), zone, { isDoulaShown: false }).words).toBe('Jul to Nov 2026');
		expect(pastLine(ended({ createdAt: '2023-09-01T15:00:00Z', endedAt: '2024-03-01T15:00:00Z' }), zone, { isDoulaShown: false }).words).toBe('Sep 2023 to Mar 2024');
		expect(pastLine(ended({ createdAt: '2026-11-01T15:00:00Z' }), zone, { isDoulaShown: false }).words).toBe('Nov 2026');
		expect(pastLine(ended({ endedAt: undefined }), zone, { isDoulaShown: false }).words).toBe('From Jul 2026');
	});

	it('adds a loss, the Doulas where there are several, and money still owed', () => {
		const lost = pastLine(ended({ birthOutcome: 'loss', doulas: [{ name: 'Priya Raman' }], owedCents: 20_000, overdueCents: 20_000, oldestOverdueDays: 10 }), zone, { isDoulaShown: true });
		expect(lost).toEqual({ words: 'Jul to Nov 2026, pregnancy ended, Priya Raman', owed: { value: '$200.00, 10 days overdue', tone: 'overdue' } });
		expect(pastLine(ended({ doulas: [{ name: 'Priya Raman' }], owedCents: 0 }), zone, { isDoulaShown: false })).toEqual({ words: 'Jul to Nov 2026' });
	});
});

describe('a request card', () => {
	const named = defined(detail.requests.waiting[0]);
	const unnamed = defined(detail.requests.waiting[1]);
	const otherReader = 'staff-9';
	const labels = (request: typeof named) => requestRows(request, zone, otherReader).map((r) => r.label);

	it('names the Doula asked for after who asked, and draws no row where none was', () => {
		expect(labels(named)).toEqual(['Due', 'Asked by', 'Doula asked for', 'Asked']);
		expect(requestRows(named, zone, otherReader)[2]?.value).toBe(named.doulaName);
		expect(labels(unnamed)).toEqual(['Asked by', 'Asked']);
	});

	it('shows the due date the request was asked with, and no due row where none was given', () => {
		expect(requestRows(named, zone, otherReader)[0]?.value).toMatch(/^May 10, 2027/);
		expect(labels(unnamed)).not.toContain('Due');
	});

	it('calls the reader "You" where the request is her own or names her as the Doula', () => {
		const rows = requestRows({ ...named, doulaStaffId: named.requestedBy }, zone, named.requestedBy);
		expect(rows.find((row) => row.label === 'Asked by')?.value).toBe('You');
		expect(rows.find((row) => row.label === 'Doula asked for')?.value).toBe('You');
		expect(requestRows(named, zone, otherReader).find((row) => row.label === 'Asked by')?.value).toBe(named.requestedByName);
	});

	it('keeps the Doula row on a refused request that named one', () => {
		const refused = { ...named, state: 'refused', decidedByName: 'Anne-Marie Ochieng-Whitfield', reason: 'No one free' };
		expect(labels(refused)).toEqual(['Due', 'Asked by', 'Doula asked for', 'Declined by', 'Reason']);
	});

	it('calls the reader "You" on a refusal she made, and names anyone else who made one', () => {
		const refused = { ...named, state: 'refused', decidedBy: 'staff-7', decidedByName: 'Anne-Marie Ochieng-Whitfield' };
		const refusedBy = (readerId: string) => requestRows(refused, zone, readerId).find((row) => row.label === 'Declined by')?.value;
		expect(refusedBy('staff-7')).toBe('You');
		expect(refusedBy(otherReader)).toBe('Anne-Marie Ochieng-Whitfield');
		expect(requestRows({ ...refused, decidedBy: undefined }, zone, otherReader).find((row) => row.label === 'Declined by')?.value).toBe(
			'Anne-Marie Ochieng-Whitfield'
		);
	});
});

describe('activityWords', () => {
	it.each([
		[entry({ event: 'created' }), 'Record added'],
		[entry({ event: 'joined' }), 'Joined with another record'],
		[entry({ event: 'erased' }), 'Data erased on request'],
		[entry({ unreadable: true }), 'Details changed (erased since)'],
		[entry({}), 'Details changed'],
		[entry({ changed: ['phone'] }), 'Phone number changed'],
		[entry({ changed: ['givenName', 'familyName'] }), 'Given name and family name changed'],
		[entry({ changed: ['addressLine2', 'addressRegion'] }), 'Address changed'],
		[entry({ changedQuestions: ['A', 'B'] }), 'Answers changed: A, B'],
		[entry({ changed: ['email'], changedQuestions: ['A'] }), 'Email address changed. Answers changed: A'],
		[entry({ changed: ['dateOfBirth'], added: ['dateOfBirth'] }), 'Date of birth added'],
		[
			entry({ changed: ['dateOfBirth', 'phone', 'addressLine2'], added: ['dateOfBirth', 'addressLine2'] }),
			'Date of birth added. Phone number and address changed'
		],
		[entry({ changed: ['addressLine1', 'addressLocality'], added: ['addressLine1', 'addressLocality'] }), 'Address added'],
		[entry({ changedQuestions: ['A', 'B'], addedQuestions: ['B'] }), 'Answers added: B. Answers changed: A'],
		[entry({ changed: ['preferredName'], removed: ['preferredName'] }), 'Preferred name removed'],
		[
			entry({ changed: ['phone', 'email', 'dateOfBirth'], added: ['dateOfBirth'], removed: ['phone'] }),
			'Date of birth added. Phone number removed. Email address changed'
		],
		[entry({ changed: ['addressLine1', 'addressLocality'], removed: ['addressLine1', 'addressLocality'] }), 'Address removed'],
		[entry({ changed: ['addressLine1', 'addressLocality'], removed: ['addressLine1'] }), 'Address changed'],
		[entry({ changedQuestions: ['A', 'B', 'C'], removedQuestions: ['B'] }), 'Answers removed: B. Answers changed: A, C'],
		[
			entry({
				event: 'joined',
				moved: { engagements: 0, engagementRequests: 0, consultationRequests: 1, portalAccounts: 0, revokedInvitations: 2, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 }
			}),
			'Joined with another record. Moved here: 1 consultation request, 2 invitations to sign in withdrawn'
		],
		[
			entry({
				event: 'joined',
				changed: ['email'],
				added: ['email'],
				moved: { engagements: 1, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 2, telehealthConsents: 0, writtenRecommendations: 0 }
			}),
			'Joined with another record. Email address added. Moved here: 1 piece of care, 2 notes'
		],
		[
			entry({
				event: 'joined',
				moved: { engagements: 0, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 }
			}),
			'Joined with another record'
		],
		[entry({ event: 'telehealth_consent_recorded', notedOn: '2026-11-20' }), 'Telehealth consent added, first written down Nov 20, 2026'],
		[entry({ event: 'telehealth_consent_recorded', unreadable: true }), 'Telehealth consent added'],
		[entry({ event: 'absorbed', fromMergedRecord: 'x' }), 'Closed as a duplicate when the two records were joined'],
		[entry({ fromMergedRecord: 'x', event: 'created' }), 'Record added (on the record that was closed)']
	])('words %j', (row, words) => {
		expect(activityWords(row)).toBe(words);
	});

	it.each([
		['request_asked', undefined, 'Birth care asked for'],
		['request_approved', undefined, 'Birth care approved'],
		['request_refused', 'No room', 'Birth care declined: No room'],
		['request_refused', undefined, 'Birth care declined'],
		['request_withdrawn', undefined, 'Birth request withdrawn'],
		['work_started', undefined, 'Birth care added']
	])('words %s', (event, reason, words) => {
		const row = entry({ event, request: { requestId: 'r', kind: 'birth', state: 'x', reason } });
		expect(activityWords(row)).toBe(words);
		expect(activityIconFor(row)).toBe('hand-heart');
	});

	it('picks an icon for each event', () => {
		expect(activityIconFor(entry({ event: 'created' }))).toBe('identification-card');
		expect(activityIconFor(entry({ event: 'strange' }))).toBe('clock-counter-clockwise');
	});
});

describe('activityFactLists', () => {
	const many = ['A', 'B', 'C', 'D', 'E'];

	it('lists every answer a sentence counted rather than named, added and changed apart', () => {
		const row = entry({ changedQuestions: [...many, 'F', 'G'], addedQuestions: ['F', 'G', 'H', 'I'] });

		expect(activityWords(row)).toBe('Answers added: F, G, H and 1 more. Answers changed: A, B, C and 2 more');
		expect(activityFactLists(row)).toStrictEqual([
			{ summary: 'All 4 answers added', items: ['F', 'G', 'H', 'I'] },
			{ summary: 'All 5 answers changed', items: many }
		]);
	});

	it('lists the answers a save cleared apart from the others', () => {
		expect(activityFactLists(entry({ changedQuestions: many, removedQuestions: many }))).toStrictEqual([
			{ summary: 'All 5 answers removed', items: many }
		]);
	});

	it('lists the answers a join counted', () => {
		expect(activityFactLists(entry({ event: 'joined', changedQuestions: many }))).toStrictEqual([
			{ summary: 'All 5 answers changed', items: many }
		]);
	});

	it.each([
		['a sentence that names every answer', entry({ changedQuestions: ['A', 'B', 'C'], addedQuestions: ['A', 'B', 'C'] })],
		['no answers', entry({ changed: ['phone'] })],
		['an unreadable change', entry({ unreadable: true, changedQuestions: many })],
		['a request', entry({ changedQuestions: many, request: { requestId: 'r', kind: 'birth', state: 'x' } })],
		['a note', entry({ event: 'note_added', changedQuestions: many })]
	])('draws no list for %s', (_, row) => {
		expect(activityFactLists(row)).toBeUndefined();
	});
});

describe('counting what is given', () => {
	it('counts the three name rows the Details section draws', () => {
		const named = detailsGiven(record({ givenName: 'Anne', familyName: 'Ochieng', preferredName: 'Annie' }));
		const unnamed = detailsGiven(record({ givenName: 'Anne', familyName: '', preferredName: '' }));

		expect(named.total).toBe(unnamed.total);
		expect(named.given - unnamed.given).toBe(2);
	});

	it('counts only the seven rows of the Details section, whatever the Practice asks', () => {
		const asks: ClientDetail['resolvedFields'] = [
			{ fieldId: 'a', label: 'A', type: 'short_text', value: 'x' },
			{ fieldId: 'b', label: 'B', type: 'short_text', value: '' }
		];
		expect(detailsGiven(record({ resolvedFields: asks })).total).toBe(7);
		expect(detailsGiven(record({ resolvedFields: [] })).total).toBe(7);
	});

	it('counts the slots that hold a value', () => {
		const { given, total } = detailsGiven(record({ dateOfBirth: '', phone: '' }));
		const full = detailsGiven(record({}));
		expect(total).toBe(full.total);
		expect(given).toBeLessThan(full.given);
	});

	it('gives no call link for an erased record', () => {
		expect(callHrefOf(record({ erasedAt: '2026-12-01T15:00:00Z' }))).toBeUndefined();
		expect(callHrefOf(record({ phone: '(585) 555-0142', erasedAt: undefined }))).toBe('tel:+15855550142');
	});
});

describe('links', () => {
	it('builds the call, mail and map links', () => {
		expect(mailHref('a@b.test')).toBe('mailto:a@b.test');
		expect(mapsHref(detail)).toBe('https://www.google.com/maps/search/?api=1&query=100%20Highland%20Ave%2C%20Rochester%2C%20NY%2014620');
		expect(mapsHref(record({ addressLine1: '', addressLocality: '', addressRegion: '', addressPostalCode: '' }))).toBeUndefined();
	});
});
