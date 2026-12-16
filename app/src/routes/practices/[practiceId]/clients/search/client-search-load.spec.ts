import { isRedirect } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { load } from './+page.js';
import { loadAs, loadEvent } from '#testing/loadEvent.js';

// #2754, #3618: every branch of the predicates themselves lives in
// #lib/roles.spec.ts. This route's own `load` only has to prove the
// wiring: it reads the ancestor layout's already-resolved Membership
// through `parent()`, rather than a second session fetch of its own.
function openAs(session: Record<string, unknown>, search: string) {
	const url = new URL(`https://example.test/practices/practice-1/clients/search${search}`);
	return loadAs(session, (read) => load(loadEvent(load, { parent: read, params: { practiceId: 'practice-1' }, url })));
}

async function redirectedTo(session: Record<string, unknown>, search: string): Promise<string> {
	try {
		await openAs(session, search);
	} catch (error) {
		if (isRedirect(error)) return error.location;
		throw error;
	}
	throw new Error('the search did not redirect');
}

describe('clients/search/+page.ts load (#3618)', () => {
	it('names the record being paired, for an owner who may join two records', async () => {
		const { parent, result } = await openAs({ roles: ['owner'], isContractor: false }, '?for=client-9');

		expect(parent).toHaveBeenCalled();
		expect(result).toEqual({ pairedId: 'client-9' });
	});

	it('sends a reader with no ?for= to the Clients list', async () => {
		expect(await redirectedTo({ roles: ['owner'], isContractor: false }, '')).toBe('/practices/practice-1/clients');
	});

	it('sends a reader whose ?for= is not an id to the Clients list', async () => {
		expect(await redirectedTo({ roles: ['owner'], isContractor: false }, '?for=a%20b')).toBe('/practices/practice-1/clients');
	});

	it('sends a reader who may not join records to the Clients list', async () => {
		expect(await redirectedTo({ roles: ['doula'], isContractor: true }, '?for=client-9')).toBe('/practices/practice-1/clients');
	});
});
