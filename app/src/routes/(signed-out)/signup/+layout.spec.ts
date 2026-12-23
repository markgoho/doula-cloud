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
		const loadFetch = vi.fn<typeof fetch>(async (input) =>
			jsonResponse(urlText(input) === '/api/session' ? { signedInAs: 'staff' } : identity)
		);

		await expect(load(loadEvent(load, { fetch: loadFetch }))).resolves.toEqual({ identity });
		expect(urlText(loadFetch.mock.calls[1]?.[0])).toMatch(/\/api\/staff\/identity$/);
	});

	it.each(['nobody', 'client'])('asks for no identity when the session is %s (#4291)', async (signedInAs) => {
		const loadFetch = vi.fn<typeof fetch>(async () => jsonResponse({ signedInAs }));

		await expect(load(loadEvent(load, { fetch: loadFetch }))).resolves.toEqual({ identity: undefined });
		expect(loadFetch).toHaveBeenCalledTimes(1);
	});
});
