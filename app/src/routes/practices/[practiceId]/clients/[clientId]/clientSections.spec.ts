import { describe, expect, it } from 'vitest';
import type { ClientDetail, RecordActivityEntry, RecordEngagement } from '#lib/clientDetail.js';
import { detail } from './clientRecord.fixture.js';
import { defined } from '#testing/defined.js';
import { sectionOfHash } from './clientSectionAddress.js';
import {
	activityFactLists,
	activityIconFor,
	activityWords,
	callHrefOf,
	careCard,
	currentCare,
	detailsGiven,
	isInviteUndelivered,
	isOffline,
	mailHref,
	mapsHref,
	pastCare,
	pastLine,
	questionsGiven,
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
const card = (over: Partial<RecordEngagement>, isDoulaShown = false) => careCard(piece(over), zone, { isDoulaShown }, now);
const fact = (over: Partial<RecordEngagement>, label: string) => card(over).facts.find((each) => each.label === label);

describe('current and past care', () => {
	it('puts what is under way first and newest first, and what ended apart', () => {
		const pieces = [
			piece({ engagementId: 'old', status: 'completed', createdAt: '2024-01-01T00:00:00Z' }),
			piece({ engagementId: 'birth', createdAt: '2026-08-01T00:00:00Z' }),
			piece({ engagementId: 'postpartum', kind: 'postpartum', status: 'intake', createdAt: '2026-11-01T00:00:00Z' })
		];
		expect(currentCare(pieces).map((each) => each.engagementId)).toEqual(['postpartum', 'birth']);
		expect(pastCare(pieces).map((each) => each.engagementId)).toEqual(['old']);
	});
});

describe('the care card', () => {
	it('leads a birth to come with its due day, and says the weeks', () => {
		const shape = card({ dueDate: '2027-01-29' });
		expect(shape).toMatchObject({ kind: 'Birth', status: 'Active', due: { month: 'Jan', day: 29, datetime: '2027-01-29' } });
		expect(shape.line).toMatch(/^\d+ weeks, due Jan 29, 2027$/);
		expect(card({ dueDate: '2028-12-01' }).line).toBe('Due Dec 1, 2028');
	});

	it('says how the pregnancy ended, and leads with an icon then', () => {
		expect(card({ birthOutcome: 'live_birth', pregnancyEndedOn: '2026-11-20', dueDate: '2026-11-25' })).toMatchObject({ line: 'Born Nov 20', due: undefined, icon: 'hand-heart' });
		expect(card({ birthOutcome: 'loss', pregnancyEndedOn: '2026-12-09' })).toMatchObject({ line: 'Pregnancy ended Dec 9', icon: 'bookmark-simple' });
		expect(card({ birthOutcome: 'loss' }).line).toBe('Pregnancy ended');
		expect(card({ birthOutcome: 'unknown' }).line).toBe('Not known how the pregnancy ended');
		expect(card({ kind: 'postpartum', status: 'intake', createdAt: '2026-12-14T15:00:00Z' })).toMatchObject({ kind: 'Postpartum', status: 'Intake', line: 'Since Dec 14' });
	});

	it('names the Doula only where the Practice has several', () => {
		expect(card({ doulas: [{ name: 'Priya Raman' }] }).facts.map((each) => each.label)).toEqual(['Next Visit', 'Contract']);
		expect(card({ doulas: [{ name: 'Priya Raman' }] }, true).facts[0]).toEqual({ label: 'Doula', icon: 'hand-heart', value: 'Priya Raman' });
		expect(card({}, true).facts[0]?.value).toBe('No Doula');
	});

	it('words the next Visit', () => {
		expect(fact({}, 'Next Visit')?.value).toBe('No Visit booked');
		expect(fact({ nextVisitAt: '2026-12-17T14:00:00Z' }, 'Next Visit')?.value).toBe('Visit tomorrow, 9:00am');
		expect(fact({ nextVisitAt: '2026-12-16T20:00:00Z' }, 'Next Visit')?.value).toBe('Visit today, 3:00pm');
		expect(fact({ nextVisitAt: '2026-12-22T15:00:00Z' }, 'Next Visit')?.value).toBe('Visit Dec 22, 10:00am');
	});

	it('words the Contract, with one not sent as needing someone', () => {
		expect(fact({}, 'Contract')?.value).toBe('No Contract yet');
		expect(fact({ contract: { state: 'signed', signedAt: '2026-09-14T15:00:00Z' } }, 'Contract')?.value).toBe('Contract signed Sep 14');
		expect(fact({ contract: { state: 'sent', sentAt: '2026-11-03T15:00:00Z' } }, 'Contract')?.value).toBe('Contract sent Nov 3, not signed');
		expect(fact({ contract: { state: 'voided' } }, 'Contract')?.value).toBe('Contract voided');
		expect(fact({ contract: { state: 'voided', voidedByErasure: true } }, 'Contract')?.value).toBe('Contract voided by erasure');
		expect(fact({ contract: { state: 'draft' } }, 'Contract')).toMatchObject({ value: 'Contract not sent', tone: 'attention' });
	});

	it('words what is owed, and draws nothing for a reader who sees no money', () => {
		expect(fact({}, 'Owed')).toBeUndefined();
		expect(fact({ owedCents: 0 }, 'Owed')?.value).toBe('Nothing owed');
		expect(fact({ owedCents: 5000 }, 'Owed')?.value).toBe('$50.00 owed');
		expect(fact({ owedCents: 75_000, owedDueAt: '2026-12-21T15:00:00Z' }, 'Owed')?.value).toBe('$750.00, due Dec 21');
		expect(fact({ owedCents: 5000, overdueCents: 5000, oldestOverdueDays: 1 }, 'Owed')).toMatchObject({ value: '$50.00, 1 day overdue', tone: 'overdue' });
		expect(fact({ owedCents: 5000, overdueCents: 5000, oldestOverdueDays: 3 }, 'Owed')?.value).toBe('$50.00, 3 days overdue');
	});

	it('opens Messages, with the new ones counted, and the plans the kind of care has', () => {
		expect(card({}).doors.map((door) => door.label)).toEqual(['Messages', 'Birth Plan', 'Care Plan']);
		expect(card({ kind: 'postpartum', newMessages: 4 }).doors).toEqual([
			{ label: 'Messages, 4 new', section: 'messages', icon: 'chat-circle' },
			{ label: 'Care Plan', section: 'care-plan', icon: 'notebook' }
		]);
	});
});

const ended = (over: Partial<RecordEngagement>) =>
	piece({ status: 'completed', createdAt: '2026-07-10T15:00:00Z', endedAt: '2026-11-02T15:00:00Z', ...over });

describe('a past piece of care', () => {
	it('says the months it ran, across a year where it crossed one', () => {
		expect(pastLine(ended({}), zone, { isDoulaShown: false }).words).toBe('Jul to Nov 2026');
		expect(pastLine(ended({ createdAt: '2023-09-01T15:00:00Z', endedAt: '2024-03-01T15:00:00Z' }), zone, { isDoulaShown: false }).words).toBe('Sep 2023 to Mar 2024');
		expect(pastLine(ended({ createdAt: '2026-11-01T15:00:00Z' }), zone, { isDoulaShown: false }).words).toBe('Nov 2026');
		expect(pastLine(ended({ endedAt: undefined }), zone, { isDoulaShown: false }).words).toBe('From Jul 2026');
	});

	it('adds a loss, the Doulas where there are several, and money still owed', () => {
		const line = pastLine(ended({ birthOutcome: 'loss', doulas: [{ name: 'Priya Raman' }], owedCents: 20_000, overdueCents: 20_000, oldestOverdueDays: 10 }), zone, { isDoulaShown: true });
		expect(line).toEqual({ words: 'Jul to Nov 2026, pregnancy ended, Priya Raman', owed: { value: '$200.00, 10 days overdue', tone: 'overdue' } });
		expect(pastLine(ended({ doulas: [{ name: 'Priya Raman' }], owedCents: 0 }), zone, { isDoulaShown: false })).toEqual({ words: 'Jul to Nov 2026' });
	});
});

describe('an invite that was not delivered', () => {
	it('is an invite sent and bounced, lost, or to a blocked address', () => {
		expect(isInviteUndelivered(record({ portalInviteStatus: 'invited', portalInviteDelivery: 'bounced' }), false)).toBe(true);
		expect(isInviteUndelivered(record({ portalInviteStatus: 'invited', portalInviteDelivery: 'dead_lettered' }), false)).toBe(true);
		expect(isInviteUndelivered(record({ portalInviteStatus: 'invited', portalInviteDelivery: undefined }), true)).toBe(true);
		expect(isInviteUndelivered(record({ portalInviteStatus: 'invited', portalInviteDelivery: undefined }), false)).toBe(false);
		expect(isInviteUndelivered(record({ portalInviteStatus: 'accepted' }), true)).toBe(false);
	});
});

describe('a request card', () => {
	const named = defined(detail.requests!.waiting[0]);
	const unnamed = defined(detail.requests!.waiting[1]);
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
		expect(labels(refused)).toEqual(['Due', 'Asked by', 'Doula asked for', 'Refused by', 'Reason']);
	});

	it('calls the reader "You" on a refusal she made, and names anyone else who made one', () => {
		const refused = { ...named, state: 'refused', decidedBy: 'staff-7', decidedByName: 'Anne-Marie Ochieng-Whitfield' };
		const refusedBy = (readerId: string) => requestRows(refused, zone, readerId).find((row) => row.label === 'Refused by')?.value;
		expect(refusedBy('staff-7')).toBe('You');
		expect(refusedBy(otherReader)).toBe('Anne-Marie Ochieng-Whitfield');
		expect(requestRows({ ...refused, decidedBy: undefined }, zone, otherReader).find((row) => row.label === 'Refused by')?.value).toBe(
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
				moved: { engagements: 0, engagementRequests: 0, consultationRequests: 1, portalAccounts: 0, revokedInvitations: 2, notes: 0 }
			}),
			'Joined with another record. Moved here: 1 consultation request, 2 invitations to sign in withdrawn'
		],
		[
			entry({
				event: 'joined',
				changed: ['email'],
				added: ['email'],
				moved: { engagements: 1, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 2 }
			}),
			'Joined with another record. Email address added. Moved here: 1 piece of care, 2 notes'
		],
		[
			entry({
				event: 'joined',
				moved: { engagements: 0, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 0 }
			}),
			'Joined with another record'
		],
		[entry({ event: 'absorbed', fromMergedRecord: 'x' }), 'Closed as a duplicate when the two records were joined'],
		[entry({ fromMergedRecord: 'x', event: 'created' }), 'Record added (on the record that was closed)']
	])('words %j', (row, words) => {
		expect(activityWords(row)).toBe(words);
	});

	it.each([
		['request_asked', undefined, 'Birth work asked for'],
		['request_approved', undefined, 'Birth work approved'],
		['request_refused', 'No room', 'Birth work refused: No room'],
		['request_refused', undefined, 'Birth work refused'],
		['request_withdrawn', undefined, 'Birth request withdrawn'],
		['work_started', undefined, 'Birth work started']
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

	it('counts the Practice questions on their own, headers and archived ones left out', () => {
		const resolvedFields: ClientDetail['resolvedFields'] = [
			{ fieldId: 'h', label: 'H', type: 'section_header', value: undefined },
			{ fieldId: 'a', label: 'A', type: 'short_text', value: 'x' },
			{ fieldId: 'b', label: 'B', type: 'short_text', value: '' },
			{ fieldId: 'c', label: 'C', type: 'multi_select', value: [] },
			{ fieldId: 'd', label: 'D', type: 'short_text', value: 'old', note: 'No longer asked' }
		];
		expect(questionsGiven(record({ resolvedFields }))).toEqual({ given: 1, total: 3 });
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

describe('links and connection', () => {
	it('builds the call, mail and map links', () => {
		expect(mailHref('a@b.test')).toBe('mailto:a@b.test');
		expect(mapsHref(detail)).toBe('https://www.google.com/maps/search/?api=1&query=100%20Highland%20Ave%2C%20Rochester%2C%20NY%2014620');
		expect(mapsHref(record({ addressLine1: '', addressLocality: '', addressRegion: '', addressPostalCode: '' }))).toBeUndefined();
	});

	it('reads a request that never arrived as offline', () => {
		expect(isOffline(new TypeError('Failed to fetch'))).toBe(true);
		expect(isOffline(new Error('500'))).toBe(false);
	});
});

describe('sectionOfHash', () => {
	const ids = ['care', 'details', 'practice-questions', 'activity'];
	it.each([
		['#care', 'care'],
		['#who-millie-is', 'details'],
		['#how-to-reach-millie', 'details'],
		['#where-millie-lives', 'details'],
		['#what-else-rooted-asks', 'practice-questions'],
		['#work', 'care'],
		['#history', 'activity'],
		['', undefined],
		['#erase-data', undefined]
	])('opens %s as %s', (hash, id) => {
		expect(sectionOfHash(hash, ids)).toBe(id);
	});
});
