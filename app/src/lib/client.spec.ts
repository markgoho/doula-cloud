import { defined } from '#testing/defined.js';
import { describe, expect, it, vi } from 'vitest';
import {
	clientsCareOf,
	createClient,
	editClient,
	loadClientCount,
	loadDoulaCounts,
	loadClients,
	mergeClient,
	dueParts,
	type ClientEditFields
} from './client.js';
import { jsonResponse as response } from './testResponse.js';
import { formatCalendarDayThisYear } from './dates.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';

describe('dueParts', () => {
	const eastern = 'America/New_York';

	it('says a due date with its lead word', () => {
		expect(dueParts({ dueDate: '2027-01-13' }, eastern)).toEqual({ lead: 'Due', day: 'Jan 13, 2027', postpartum: '', bornOn: '' });
	});

	it('says nothing for a line with no day', () => {
		expect(dueParts({}, eastern)).toEqual({ lead: '', day: '', postpartum: '', bornOn: '' });
	});

	it('says a live birth by the weeks since and keeps the day', () => {
		const parts = dueParts({ pregnancyEndedOn: '2020-01-02', birthOutcome: 'live_birth' }, eastern);
		expect(parts).toMatchObject({ lead: '', day: 'Jan 2, 2020', bornOn: '2020-01-02' });
		expect(parts.postpartum).toMatch(/weeks postpartum$/);
	});

	it.each(['loss', 'unknown', undefined])('says a pregnancy that ended in %s as ended, never postpartum', (birthOutcome) => {
		expect(dueParts({ pregnancyEndedOn: '2026-10-30', birthOutcome }, eastern)).toEqual({
			lead: 'Ended',
			day: 'Oct 30, 2026',
			postpartum: '',
			bornOn: ''
		});
	});

	it('formats the day as its caller asks', () => {
		const now = new Date('2026-11-13T14:00:00Z');
		const thisYear = (day: string) => formatCalendarDayThisYear(day, eastern, now);
		expect(dueParts({ dueDate: '2026-12-04' }, eastern, thisYear).day).toBe('Dec 4');
		expect(dueParts({ dueDate: '2027-01-13' }, eastern, thisYear).day).toBe('Jan 13, 2027');
	});
});

const editFields: ClientEditFields = {
	givenName: 'Ada',
	familyName: 'Lovelace',
	preferredName: '',
	email: 'ada@example.com',
	phone: '',
	addressLine1: '',
	addressLine2: '',
	addressLocality: '',
	addressRegion: '',
	addressPostalCode: '',
	dateOfBirth: '',
	fieldValues: { pronouns: 'she/her' }
};

describe('clientsCareOf', () => {
	it.each([
		[new URLSearchParams().get('care'), ''],
		['past', 'past'],
		['nowork', 'nowork'],
		['nowork,past', 'past,nowork'],
		['everyone', '']
	])('reads %s from the address as "%s"', (text, care) => {
		expect(clientsCareOf(text)).toBe(care);
	});
});

describe('loadClientCount', () => {
	it('reads the count path and returns the two numbers', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ records: 22 }));

		await expect(loadClientCount(fetcher, 'practice-1')).resolves.toEqual({ records: 22 });
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/count');
	});

	it('throws on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ message: 'You cannot see this Practice.' }, 403));

		await expect(loadClientCount(fetcher, 'practice-1')).rejects.toThrow('You cannot see this Practice.');
	});
});

describe('loadDoulaCounts', () => {
	it('reads the doula-counts path and returns the counts', async () => {
		const counts = { mine: 1, doulas: { 'staff-1': 1, 'staff-2': 3 } };
		const fetcher = vi.fn().mockResolvedValue(response(counts));

		await expect(loadDoulaCounts(fetcher, 'practice-1')).resolves.toEqual(counts);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/doula-counts');
	});

	it('throws on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ message: 'You cannot see this Practice.' }, 403));

		await expect(loadDoulaCounts(fetcher, 'practice-1')).rejects.toThrow('You cannot see this Practice.');
	});
});

describe('loadClients', () => {
	it('fetches the practice clients path and returns the decoded page', async () => {
		const page = {
			items: [
				{ clientId: 'client-1', name: 'Ada Lovelace', email: 'ada@example.com', hasWork: true, portalInviteStatus: 'invited', portalInviteDelivery: 'sent' },
				{ clientId: 'client-2', name: 'Grace Hopper', email: 'grace@example.com', hasWork: false }
			],
			hasMore: false
		};
		const fetcher = vi.fn().mockResolvedValue(response(page));

		const result = await loadClients(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients');
		expect(result).toEqual(page);
	});

	it('sends a cursor in a POST body with every filter, and never in the address (#4011)', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { showOwing: true, doula: 'staff-1', due: '2027-03', order: 'owed', cursor: 'next-page' });

		const [path, init] = defined(sentRequests(fetcher)[0]);
		expect(path).toBe('/api/practices/practice-1/clients/list');
		expect(init?.method).toBe('POST');
		expect(sentJson(init)).toEqual({
			name: '',
			all: false,
			mine: false,
			owes: true,
			noContract: false,
			doula: 'staff-1',
			due: '2027-03',
			dueFrom: '',
			dueTo: '',
			order: 'owed',
			needs: false,
			live: false,
			care: '',
			cursor: 'next-page'
		});
	});

	it('appends all=true when showAll is set', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { showAll: true });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients?all=true');
	});

	it('appends mine=true when showMine is set (#2624)', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { showMine: true });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients?mine=true');
	});

	it('appends owes=true and noContract=true when showOwing and showNoContract are set (#2724)', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { showMine: true, showOwing: true, showNoContract: true });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients?mine=true&owes=true&noContract=true');
	});

	it('appends the Doula beside every other param', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { showOwing: true, doula: 'staff-1' });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients?owes=true&doula=staff-1');
	});

	it('sends a name in a POST body, with every other filter, and never in the address (#1829)', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', {
			showAll: true,
			showMine: true,
			showOwing: true,
			showNoContract: true,
			doula: 'staff-1',
			dueFrom: '2027-03-01',
			dueTo: '2027-03-15',
			name: 'Anne & Marie 100%',
			order: 'name',
			cursor: 'next-page'
		});

		const [path, init] = defined(sentRequests(fetcher)[0]);
		expect(path).toBe('/api/practices/practice-1/clients/list');
		expect(path).not.toContain('Anne');
		expect(init?.method).toBe('POST');
		expect(sentJson(init)).toEqual({
			name: 'Anne & Marie 100%',
			all: true,
			mine: true,
			owes: true,
			noContract: true,
			doula: 'staff-1',
			due: '',
			dueFrom: '2027-03-01',
			dueTo: '2027-03-15',
			order: 'name',
			needs: false,
			live: false,
			care: '',
			cursor: 'next-page'
		});
	});

	it('asks for a due month, or for chosen days, after the Doula and before the order (#2871)', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { doula: 'staff-1', due: '2027-03', order: 'name' });
		await loadClients(fetcher, 'practice-1', { dueFrom: '2027-03-01', dueTo: '2027-03-15' });
		await loadClients(fetcher, 'practice-1', { dueFrom: '2027-03-01' });

		expect(fetcher).toHaveBeenNthCalledWith(1, '/api/practices/practice-1/clients?doula=staff-1&due=2027-03&order=name');
		expect(fetcher).toHaveBeenNthCalledWith(2, '/api/practices/practice-1/clients?dueFrom=2027-03-01&dueTo=2027-03-15');
		expect(fetcher).toHaveBeenNthCalledWith(3, '/api/practices/practice-1/clients');
	});

	it('asks for live records only, in the address and in a body (#4127)', async () => {
		const fetcher = vi.fn().mockImplementation(async () => response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { live: true });
		await loadClients(fetcher, 'practice-1', { live: true, name: 'Camille' });

		expect(fetcher).toHaveBeenNthCalledWith(1, '/api/practices/practice-1/clients?live=true');
		expect(sentJson(sentRequests(fetcher)[1]?.[1])).toMatchObject({ live: true, name: 'Camille' });
	});

	it('sends the unset filters of a named list as off', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { name: 'Camille' });

		expect(sentJson(sentRequests(fetcher)[0]?.[1])).toEqual({
			name: 'Camille',
			all: false,
			mine: false,
			owes: false,
			noContract: false,
			doula: '',
			due: '',
			dueFrom: '',
			dueTo: '',
			order: '',
			needs: false,
			live: false,
			care: '',
			cursor: ''
		});
	});

	it('throws with the response body text when a named list is refused', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('forbidden', 403));

		await expect(loadClients(fetcher, 'practice-1', { name: 'Camille' })).rejects.toThrow('forbidden');
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('forbidden', 403));

		await expect(loadClients(fetcher, 'practice-1')).rejects.toThrow('forbidden');
	});
});

const createFields = {
	givenName: 'Ada',
	familyName: 'Lovelace',
	preferredName: '',
	email: 'ada@example.com',
	phone: '',
	dateOfBirth: ''
};

describe('createClient', () => {
	it('posts the typed fields and override flag to the practice clients path', async () => {
		const saved = { id: 'client-1', ...createFields, addressLine1: '', addressLine2: '', addressLocality: '', addressRegion: '', addressPostalCode: '' };
		const fetcher = vi.fn().mockResolvedValue(response(saved));

		const result = await createClient(fetcher, 'practice-1', createFields, false);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ...createFields, override: false })
		});
		expect(result).toEqual({ conflict: false, record: saved });
	});

	it('sends override: true when told to', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ id: 'client-1', ...createFields }));

		await createClient(fetcher, 'practice-1', createFields, true);

		expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
			body: JSON.stringify({ ...createFields, override: true })
		});
	});

	it('names the Consultation Request the Client is added from (#3177)', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ id: 'client-1', ...createFields }));

		await createClient(fetcher, 'practice-1', createFields, false, { consultationRequestId: 'request-1' });

		expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
			body: JSON.stringify({ ...createFields, consultationRequestId: 'request-1', override: false })
		});
	});

	it('decodes a 409 into a named conflict rather than throwing', async () => {
		const matches = [{ id: 'client-2', ...editFields, givenName: 'Ada', engagements: [] }];
		const fetcher = vi.fn().mockResolvedValue(response({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches } }, 409));

		const result = await createClient(fetcher, 'practice-1', createFields, false);

		expect(result).toEqual({ conflict: true, matches });
	});

	it('throws with the response body text on a non-conflict, non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('givenName is required', 400));

		await expect(
			createClient(fetcher, 'practice-1', { ...createFields, givenName: '' }, false)
		).rejects.toThrow('givenName is required');
	});
});

describe('editClient', () => {
	it('puts the full record, override flag included, to the client path', async () => {
		const saved = { id: 'client-1', ...editFields };
		const fetcher = vi.fn().mockResolvedValue(response(saved));

		const result = await editClient(fetcher, 'practice-1', 'client-1', editFields, false);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ...editFields, override: false })
		});
		expect(result).toEqual({ conflict: false, record: saved });
	});

	it('sends override: true when told to', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ id: 'client-1', ...editFields }));

		await editClient(fetcher, 'practice-1', 'client-1', editFields, true);

		const body = sentJson(sentRequests(fetcher)[0]?.[1]) as { override: boolean };
		expect(body.override).toBe(true);
	});

	it('decodes a 409 into a named conflict, carrying substitution, rather than throwing', async () => {
		const matches = [{ id: 'client-2', ...editFields, givenName: 'Ada', engagements: [], wouldSurvive: true }];
		const fetcher = vi
			.fn()
			.mockResolvedValue(response({ code: 'CONFLICT', message: 'A Client on file may be the same person.', conflict: { matches, substitution: false } }, 409));

		const result = await editClient(fetcher, 'practice-1', 'client-1', editFields, false);

		expect(result).toEqual({ conflict: true, matches, substitution: false });
	});

	// #1610: edit.go answers 409 for an erased or a merged record too, with
	// a message and no matches. That is a refusal, not a gate.
	it('throws a 409 that names no match, with its own message', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			response(
				{ code: 'ALREADY_EXISTS', message: "this client's data has been erased and cannot be edited" },
				409
			)
		);

		await expect(editClient(fetcher, 'practice-1', 'client-1', editFields, false)).rejects.toThrow(
			"this client's data has been erased and cannot be edited"
		);
	});

	it('throws a create 409 that carries no conflict, with its own message', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ code: 'CONFLICT', message: 'That request is already added.' }, 409));

		await expect(createClient(fetcher, 'practice-1', createFields, false)).rejects.toThrow('That request is already added.');
	});

	it('decodes gate one (substitution: true, which offers no merge)', async () => {
		const matches = [{ id: 'client-2', ...editFields, givenName: 'Ada', engagements: [], wouldSurvive: false }];
		const fetcher = vi
			.fn()
			.mockResolvedValue(response({ code: 'CONFLICT', message: 'Another Client on file has that name.', conflict: { matches, substitution: true } }, 409));

		const result = await editClient(fetcher, 'practice-1', 'client-1', editFields, false);

		expect(result).toEqual({ conflict: true, matches, substitution: true });
	});

	it('throws with the response body text on a non-conflict, non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response("This Client can't be found", 404));

		await expect(editClient(fetcher, 'practice-1', 'client-1', editFields, false)).rejects.toThrow(
			"This Client can't be found"
		);
	});
});

describe('mergeClient', () => {
	it('posts the typed fields plus otherClientId to the merge path', async () => {
		const survivor = { id: 'client-2', ...editFields };
		const fetcher = vi.fn().mockResolvedValue(response(survivor));

		const result = await mergeClient(fetcher, 'practice-1', 'client-1', editFields, 'client-2');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1/merge', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ...editFields, otherClientId: 'client-2' })
		});
		expect(result).toEqual(survivor);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('this client record has already been merged into another', 409));

		await expect(
			mergeClient(fetcher, 'practice-1', 'client-1', editFields, 'client-2')
		).rejects.toThrow('this client record has already been merged into another');
	});
});

describe('saving past the end of portal access (#4318)', () => {
	it('says so on an edit and on a merge', async () => {
		const fetcher = vi.fn().mockImplementation(() => Promise.resolve(response({ id: 'client-1', ...editFields })));

		await editClient(fetcher, 'practice-1', 'client-1', editFields, false, true);
		await mergeClient(fetcher, 'practice-1', 'client-1', editFields, 'client-2', true);

		expect(sentRequests(fetcher).map(([, init]) => sentJson(init))).toEqual([
			expect.objectContaining({ endPortalAccess: true }),
			expect.objectContaining({ endPortalAccess: true })
		]);
	});
});

describe('the Clients list order (#2869)', () => {
	it('puts the order in the address of a GET', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadClients(fetcher, 'practice-1', { order: 'owed' });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients?order=owed');
	});
});
