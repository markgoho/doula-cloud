import { describe, expect, it } from 'vitest';
import type { ClientDetail, RecordActivityEntry, RecordEngagement } from '#lib/clientDetail.js';
import { detail } from './clientRecord.fixture.js';
import { sectionOfHash } from './clientSectionAddress.js';
import {
	activityFactLists,
	activityIconFor,
	activityWords,
	callHrefOf,
	detailsGiven,
	careStateLine,
	headerFacts,
	isOffline,
	mailHref,
	mapsHref,
	pieceStrip,
	questionsGiven,
	requestRows,
	cardRows
} from './clientSections.js';

const zone = 'America/New_York';
const piece = (over: Partial<RecordEngagement>): RecordEngagement => ({
	engagementId: 'e',
	kind: 'birth',
	status: 'active',
	createdAt: '2026-09-12T15:00:00Z',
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

describe('careStateLine', () => {
	it('says nothing with no care', () => {
		expect(careStateLine([])).toBeUndefined();
	});

	it.each([
		[[piece({})]],
		[[piece({ status: 'completed', endedAt: '2025-10-30T15:00:00Z' })]],
		[[piece({ status: 'completed' })]]
	])('says nothing of one piece, which its card and the header already say', (pieces) => {
		expect(careStateLine(pieces)).toBeUndefined();
	});

	it('names a gap of a month or more, in months and in years', () => {
		const before = piece({ engagementId: 'a', status: 'completed', createdAt: '2025-03-01T15:00:00Z', endedAt: '2025-10-30T15:00:00Z' });
		const now = piece({ engagementId: 'b', kind: 'postpartum', createdAt: '2026-12-01T15:00:00Z' });
		expect(careStateLine([before, now])).toBe(
			'Postpartum care is active. The birth care before it ended 13 months earlier.'
		);
		const long = { ...now, createdAt: '2028-02-01T15:00:00Z' };
		expect(careStateLine([before, long])).toContain('about 2 years earlier');
		const one = { ...now, createdAt: '2025-11-20T15:00:00Z' };
		expect(careStateLine([before, one])).toContain(', following the birth care.');
		const near = { ...now, createdAt: '2025-12-05T15:00:00Z' };
		expect(careStateLine([before, near])).toContain('1 month earlier');
		const early = { ...now, createdAt: '2025-11-02T15:00:00Z' };
		expect(careStateLine([{ ...before, endedAt: '2025-10-30T15:00:00Z' }, early])).toContain('following');
	});

	it('says following when the earlier care is still under way or has no end', () => {
		const earlier = piece({ engagementId: 'a' });
		const now = piece({ engagementId: 'b', kind: 'postpartum', createdAt: '2026-12-01T15:00:00Z' });
		expect(careStateLine([earlier, now])).toBe('Postpartum care is active, following the birth care.');
	});

	it('lists the pieces before a newest one', () => {
		const a = piece({ engagementId: 'a', status: 'completed', createdAt: '2025-01-01T15:00:00Z', endedAt: '2025-07-28T15:00:00Z' });
		const b = piece({ engagementId: 'b', kind: 'postpartum', status: 'completed', createdAt: '2025-02-01T15:00:00Z', endedAt: '2025-08-03T15:00:00Z' });
		const c = piece({ engagementId: 'c', kind: 'postpartum', createdAt: '2026-12-01T15:00:00Z' });
		expect(careStateLine([a, b, c])).toBe(
			'Postpartum care is active. Two pieces of care before it: postpartum ended 15 months earlier, birth ended 16 months earlier.'
		);
		expect(careStateLine([a, b, { ...c, createdAt: '2025-08-20T15:00:00Z' }])).toContain('postpartum ended just before, birth ended just before.');
		const noEnd = { ...a, endedAt: undefined };
		expect(careStateLine([noEnd, b, c])).toContain('birth ended.');
		const many = Array.from({ length: 11 }, (_, index) => ({ ...a, engagementId: `x${index}` }));
		expect(careStateLine([...many, c])).toContain('11 pieces of care before it');
	});
});

const owed = (engagements: RecordEngagement[]) =>
	headerFacts(record({ engagements, owed: { cents: 25_000, oldestOverdueDays: 339 } }), zone, { showDoula: true }).owed;

describe('headerFacts', () => {
	it('reads two pieces under way with a doula line for each', () => {
		const facts = headerFacts(
			record({
				engagements: [
					piece({ doulas: [{ name: 'Priya Raman' }] }),
					piece({ engagementId: 'b', kind: 'postpartum', status: 'intake', createdAt: '2026-11-01T15:00:00Z', doulas: [] })
				]
			}),
			zone,
			{ showDoula: true }
		);
		expect(facts.care.lines).toEqual(['Postpartum, Intake', 'Birth, Active']);
		expect(facts.doula?.lines).toEqual(['Postpartum: No Doula yet', 'Birth: Priya Raman']);
	});

	it('says no care yet, with no Doula fact, and no Owed for a person never billed', () => {
		const facts = headerFacts(record({ engagements: [], requests: { waiting: [], refused: [] }, owed: { cents: 0, oldestOverdueDays: 0 } }), zone, { showDoula: true });
		expect(facts.care.lines).toEqual(['No care yet']);
		expect(facts.doula).toBeUndefined();
		expect(facts.owed).toBeUndefined();
	});

	it('says what was asked for while nothing is under way, birth first', () => {
		const waiting = detail.requests!.waiting;
		const facts = headerFacts(record({ engagements: [], requests: { waiting: [waiting[0]!, waiting[1]!], refused: [] } }), zone, { showDoula: true });
		expect(facts.care.lines).toEqual(['Birth and postpartum asked for']);
		const reversed = headerFacts(record({ engagements: [], requests: { waiting: [waiting[1]!, waiting[0]!], refused: [] } }), zone, { showDoula: true });
		expect(reversed.care.lines).toEqual(['Birth and postpartum asked for']);
	});

	it('says no care under way where care has ended and none is asked for', () => {
		const ended = piece({ status: 'completed', endedAt: '2025-10-30T15:00:00Z' });
		const facts = headerFacts(record({ engagements: [ended], requests: { waiting: [], refused: [] } }), zone, { showDoula: true });
		expect(facts.care.lines).toEqual(['No care under way']);
	});

	it('reads owed in each of its three ways, and draws nothing for a contractor', () => {
		const owed = (cents: number, days: number) =>
			headerFacts(record({ owed: { cents, oldestOverdueDays: days } }), zone, { showDoula: false }).owed;
		expect(owed(0, 0)).toEqual({ lines: ['Nothing owed'] });
		expect(owed(75_000, 0)).toEqual({ lines: ['$750.00'] });
		expect(owed(40_000, 1)).toEqual({ lines: ['$400.00'], badge: '1 day overdue' });
		expect(headerFacts(record({ owed: undefined }), zone, { showDoula: false }).owed).toBeUndefined();
		expect(headerFacts(record({ createdAt: undefined }), zone, { showDoula: false }).since).toBeUndefined();
	});

	it('says whose the owed figure is when it is not the care the header names', () => {
		const underWay = piece({ engagementId: 'a', kind: 'postpartum', status: 'intake', owedCents: 0 });
		const ended = piece({ engagementId: 'b', status: 'completed', endedAt: '2025-12-06T15:00:00Z', owedCents: 25_000 });
		expect(owed([underWay, ended])).toEqual({
			lines: ['$250.00'],
			badge: '339 days overdue',
			note: 'on the birth care that ended'
		});
		const earlier = piece({ engagementId: 'd', status: 'completed', endedAt: '2024-05-01T15:00:00Z', owedCents: 0 });
		expect(owed([underWay, ended, earlier])?.note).toBe('on the birth care that ended Dec 6, 2025');
		expect(owed([underWay, { ...ended, endedAt: undefined }])?.note).toBe('on the birth care that ended');
		expect(owed([underWay, ended, { ...ended, engagementId: 'c', kind: 'postpartum' }])?.note).toBe('across 2 pieces of care');
		expect(owed([{ ...underWay, owedCents: 25_000 }, ended])?.note).toBe('across 2 pieces of care');
		expect(owed([{ ...underWay, owedCents: 25_000 }])?.note).toBeUndefined();
		expect(owed([underWay])?.note).toBeUndefined();
	});

	it('reads Record: Erased for an erased record', () => {
		const facts = headerFacts(record({ erasedAt: '2026-12-02T15:00:00Z' }), zone, { showDoula: true });
		expect(facts.care).toEqual({ label: 'Record', lines: ['Erased Dec 2, 2026'] });
		expect(facts.since).toBe('Jul 2026');
	});
});

const row = (p: Partial<RecordEngagement>, label: string) => cardRows(piece(p), zone, { showDoula: false }).find((r) => r.label === label);

describe('the care card', () => {
	it('strips an ended piece by how it ended', () => {
		expect(pieceStrip(piece({ status: 'completed', birthOutcome: 'loss' }), zone)).toMatchObject({ icon: 'bookmark-simple', day: undefined });
		expect(pieceStrip(piece({ status: 'completed', endedAt: '2025-10-30T15:00:00Z' }), zone)).toMatchObject({ icon: 'check', day: 'Oct 30, 2025' });
		expect(pieceStrip(piece({}), zone)).toMatchObject({ icon: 'hand-heart', status: 'Active', day: 'since Sep 12, 2026' });
	});

	it('draws only the rows the read served, without Doula on a Practice of one', () => {
		const labels = (p: RecordEngagement, hasDoula = true) => cardRows(p, zone, { showDoula: hasDoula }).map((row) => row.label);
		expect(labels(piece({ dueDate: '2027-01-14' }))).toEqual(['Due', 'Doula', 'Contract']);
		expect(labels(piece({}), false)).toEqual(['Contract']);
		expect(labels(piece({ status: 'completed', birthOutcome: 'live_birth', pregnancyEndedOn: '2025-09-02', owedCents: 0 }))).toEqual(['Born', 'Doula', 'Contract', 'Owed']);
		expect(row({ birthOutcome: 'live_birth', pregnancyEndedOn: '2025-11-26' }, 'Born')?.value).toMatch(/^Nov 26, 2025 \(\d+ weeks postpartum\)$/);
		expect(row({ status: 'completed', birthOutcome: 'live_birth', pregnancyEndedOn: '2025-11-26' }, 'Born')?.value).toBe('Nov 26, 2025');
		expect(labels(piece({ birthOutcome: 'unknown' }))).toContain('Birth outcome');
		expect(cardRows(piece({ birthOutcome: 'loss' }), zone, { showDoula: false })[0]?.value).toBe('The pregnancy ended without a living baby');
	});

	it('words the Contract and the Owed rows', () => {
		expect(row({ contract: { state: 'sent', sentAt: '2026-11-03T15:00:00Z' } }, 'Contract')?.value).toBe('Sent Nov 3, not signed');
		expect(row({ contract: { state: 'signed', signedAt: '2026-08-02T15:00:00Z' } }, 'Contract')?.value).toBe('Signed Aug 2, 2026');
		expect(row({ contract: { state: 'voided' } }, 'Contract')?.value).toBe('Voided');
		expect(row({ contract: { state: 'draft' } }, 'Contract')?.badge?.variant).toBe('warning');
		expect(row({ owedCents: 5000 }, 'Owed')).toEqual({ label: 'Owed', value: '$50.00' });
		expect(row({ owedCents: 5000, overdueCents: 5000, oldestOverdueDays: 3 }, 'Owed')?.badge).toEqual({ label: '3 days overdue', variant: 'error' });
		expect(row({ owedCents: 0 }, 'Owed')?.value).toBe('Nothing owed');
		expect(row({ owedCents: 75_000, owedDueAt: '2026-12-21T15:00:00Z' }, 'Owed')).toEqual({ label: 'Owed', value: '$750.00, due Dec 21' });
		expect(row({ dueDate: '2027-01-14' }, 'Due')?.value).toMatch(/^Jan 14, 2027/);
	});
});

describe('a request card', () => {
	const [named, unnamed] = detail.requests!.waiting;
	const otherReader = 'staff-9';
	const labels = (request: typeof named) => requestRows(request!, zone, otherReader).map((r) => r.label);

	it('names the Doula asked for after who asked, and draws no row where none was', () => {
		expect(labels(named)).toEqual(['Due', 'Asked by', 'Doula asked for', 'Asked']);
		expect(requestRows(named!, zone, otherReader)[2]?.value).toBe(named!.doulaName);
		expect(labels(unnamed)).toEqual(['Asked by', 'Asked']);
	});

	it('shows the due date the request was asked with, and no due row where none was given', () => {
		expect(requestRows(named!, zone, otherReader)[0]?.value).toMatch(/^May 10, 2027/);
		expect(labels(unnamed)).not.toContain('Due');
	});

	it('calls the reader "You" where the request is her own or names her as the Doula', () => {
		const rows = requestRows({ ...named!, doulaStaffId: named!.requestedBy }, zone, named!.requestedBy);
		expect(rows.find((row) => row.label === 'Asked by')?.value).toBe('You');
		expect(rows.find((row) => row.label === 'Doula asked for')?.value).toBe('You');
		expect(requestRows(named!, zone, otherReader).find((row) => row.label === 'Asked by')?.value).toBe(named!.requestedByName);
	});

	it('keeps the Doula row on a refused request that named one', () => {
		const refused = { ...named!, state: 'refused', decidedByName: 'Anne-Marie Ochieng-Whitfield', reason: 'No one free' };
		expect(labels(refused)).toEqual(['Due', 'Asked by', 'Doula asked for', 'Refused by', 'Reason']);
	});

	it('calls the reader "You" on a refusal she made, and names anyone else who made one', () => {
		const refused = { ...named!, state: 'refused', decidedBy: 'staff-7', decidedByName: 'Anne-Marie Ochieng-Whitfield' };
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
		const asks = [
			{ fieldId: 'a', label: 'A', type: 'short_text', value: 'x' },
			{ fieldId: 'b', label: 'B', type: 'short_text', value: '' }
		];
		expect(detailsGiven(record({ resolvedFields: asks })).total).toBe(7);
		expect(detailsGiven(record({ resolvedFields: [] })).total).toBe(7);
	});

	it('counts the Practice questions on their own, headers and archived ones left out', () => {
		const resolvedFields = [
			{ fieldId: 'h', label: 'H', type: 'section_header' },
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
