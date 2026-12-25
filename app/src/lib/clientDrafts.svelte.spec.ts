import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '#testing/apiMock.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import {
	SAVE_AFTER_MS,
	discardClientDraft,
	dropDraft,
	loadClientDrafts,
	saveDraftIfWaiting,
	saveDraftSoon,
	stopSavingDraft
} from './clientDrafts.js';
import { intakeDraft } from './intakeDraft.svelte.js';
import { forgetSignal, noteNoSignal, noteSignal } from './signalState.svelte.js';
import { jsonResponse } from './testResponse.js';
import { forgetTypedForms } from './typedForms.js';

vi.mock('./api.js', () => import('#testing/apiMock.js'));

const DRAFTS = '/api/practices/practice-1/client-drafts';
const refuse = () => Promise.resolve(jsonResponse({ message: 'No' }, 403));
const done = () => Promise.resolve(new Response(undefined, { status: 204 }));

interface Sent {
	path: string;
	method: string | undefined;
	keepalive: boolean | undefined;
	body?: unknown;
}

function sent(): Sent[] {
	return sentRequests(apiFetch).map(([path, init]) => ({
		path,
		method: init?.method,
		keepalive: init?.keepalive,
		...(init?.body !== undefined && { body: sentJson(init) })
	}));
}

const wait = () => vi.advanceTimersByTimeAsync(SAVE_AFTER_MS);

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	forgetTypedForms();
	apiFetch.mockReset();
	apiFetch.mockImplementation(done);
	intakeDraft.start('practice-1');
});

afterEach(async () => {
	await stopSavingDraft();
	intakeDraft.forget();
	forgetSignal();
	vi.useRealTimers();
});

function type(changes: Parameters<typeof intakeDraft.type>[0]) {
	intakeDraft.type(changes);
	saveDraftSoon();
}

describe('the drafts of a Practice', () => {
	it('are read, and one is discarded', async () => {
		const draft = { id: 'd-1', givenName: 'Millie' };
		const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ items: [draft] })).mockResolvedValueOnce(new Response(undefined, { status: 204 }));

		expect(await loadClientDrafts(fetcher, 'practice-1')).toEqual([draft]);
		await discardClientDraft(fetcher, 'practice-1', 'd-1');

		expect(fetcher.mock.calls.map(([path]) => path as string)).toEqual([DRAFTS, `${DRAFTS}/d-1`]);
	});

	it('say what the service refused', async () => {
		await expect(loadClientDrafts(refuse, 'practice-1')).rejects.toThrow('No');
		await expect(discardClientDraft(refuse, 'practice-1', 'd-1')).rejects.toThrow('No');
	});
});

describe('the open form', () => {
	it('is saved once, a moment after the last key', async () => {
		type({ givenName: 'Mil' });
		await vi.advanceTimersByTimeAsync(SAVE_AFTER_MS - 1);
		type({ givenName: 'Millie', phone: '585' });
		expect(sent()).toEqual([]);
		await wait();

		const body = { givenName: 'Millie', familyName: '', preferredName: '', email: '', phone: '585' };
		expect(sent()).toEqual([{ path: `${DRAFTS}/${intakeDraft.id!}`, method: 'PUT', keepalive: false, body }]);
		expect(intakeDraft.isSaved).toBe(true);
	});

	it('is saved at once when it is left, and not twice', () => {
		type({ givenName: 'Millie' });

		saveDraftIfWaiting(true);
		saveDraftIfWaiting(true);

		expect(sent()).toMatchObject([{ method: 'PUT', keepalive: true }]);
	});

	it('that was emptied again is no draft', async () => {
		type({ givenName: 'Millie' });
		await wait();
		type({ givenName: ' ' });
		await wait();

		expect(sent().map(({ method }) => method)).toEqual(['PUT', 'DELETE']);
	});

	it('from a Consultation Request names it, and copies neither its email address nor its phone number', async () => {
		intakeDraft.carry({ name: 'Dana', dateOfBirth: '', email: 'dana@example.com', phone: '585' });
		intakeDraft.carryRequest('request-1');
		saveDraftSoon();
		await wait();
		expect(sent()).toEqual([]);

		type({ familyName: 'Whitfield' });
		await wait();

		expect(sent()).toMatchObject([{ body: { givenName: 'Dana', familyName: 'Whitfield', email: '', phone: '', consultationRequestId: 'request-1' } }]);
	});

	it('is not called saved when the service refuses it, or while something newer is typed', async () => {
		apiFetch.mockResolvedValueOnce(jsonResponse({ message: 'No' }, 500));
		type({ givenName: 'Mil' });
		await wait();
		expect(intakeDraft.isSaved).toBe(false);

		type({ givenName: 'Mill' });
		saveDraftIfWaiting();
		type({ givenName: 'Millie' });
		await vi.advanceTimersByTimeAsync(0);
		expect(intakeDraft.isSaved).toBe(false);
		await wait();
		expect(intakeDraft.isSaved).toBe(true);
	});

	it('is saved once the signal is back', async () => {
		noteNoSignal();
		apiFetch.mockRejectedValueOnce(new TypeError('lost'));
		type({ givenName: 'Millie' });
		await wait();

		noteSignal();
		await wait();

		expect(sent()).toHaveLength(2);
		expect(intakeDraft.isSaved).toBe(true);
	});
});

describe('a form that ended in a Client already on file', () => {
	it('is dropped, after what was being saved', async () => {
		type({ givenName: 'Millie' });
		saveDraftIfWaiting();

		await dropDraft('practice-1');

		expect(sent().map(({ method }) => method)).toEqual(['PUT', 'DELETE']);
	});

	it('asks nothing when nobody typed, and leaves one that could not be deleted', async () => {
		await dropDraft('practice-1');
		expect(sent()).toEqual([]);

		intakeDraft.type({ givenName: 'Millie' });
		apiFetch.mockRejectedValueOnce(new TypeError('lost'));
		await expect(dropDraft('practice-1')).resolves.toBeUndefined();
	});
});
