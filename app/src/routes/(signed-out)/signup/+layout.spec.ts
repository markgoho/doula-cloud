import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEvent } from '#testing/loadEvent.js';
import { jsonResponse, urlText } from '#lib/testResponse.js';
import { load } from './+layout.js';

const identity = { email: 'priya@example.com', firstName: 'Priya', lastName: 'Sharma' };

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('/signup +layout.ts load (#3377)', () => {
	it('reads who is signed in through the fetch it is passed', async () => {
		const loadFetch = vi.fn<typeof fetch>(async () => jsonResponse(identity));

		await expect(load(loadEvent(load, { fetch: loadFetch }))).resolves.toEqual({ identity });
		expect(urlText(loadFetch.mock.calls[0]?.[0])).toMatch(/\/api\/staff\/identity$/);
	});

	it('is nobody when there is no session', async () => {
		const loadFetch = vi.fn<typeof fetch>(async () => jsonResponse('no', 401));

		await expect(load(loadEvent(load, { fetch: loadFetch }))).resolves.toEqual({ identity: undefined });
	});
});
