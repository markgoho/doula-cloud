import { describe, expect, it, vi } from 'vitest';
import { loadEvent } from '#testing/loadEvent.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetch } from '#testing/apiMock.js';
import { load } from './+layout.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

// #1609: the predicate itself is covered once in #lib/roles.spec.ts. This
// load only has to prove the wiring: it reads the ancestor layout's
// already-resolved Membership through `parent()`, the same as the
// search's own load.
describe('clients/new/+layout.ts load (#1609)', () => {
	it.each([
		[['doula'], true, true],
		[['owner'], false, false]
	])('reads %j with isContractor %s as a contractor Doula: %s', async (roles, isContractor, expected) => {
		const parent = vi.fn().mockResolvedValue({
			session: { practiceId: 'practice-1', practiceName: 'Test Practice', roles, isContractor }
		});

		const result = await load(loadEvent(load, { parent }));

		expect(parent).toHaveBeenCalled();
		expect(result).toEqual({ isContractor: expected });
	});
});

function open(isContractor: boolean, draftId: string) {
	const session = { practiceId: 'practice-1', practiceName: 'Test Practice', roles: ['doula'], isContractor };
	return load(
		loadEvent(load, {
			params: { practiceId: 'practice-1' },
			parent: vi.fn().mockResolvedValue({ session }),
			url: new URL(`https://example.test/practices/practice-1/clients/new/name?draft=${draftId}`)
		})
	);
}

describe('clients/new/+layout.ts load, opened on a draft (#1715)', () => {
	const draft = { id: 'd-1', givenName: 'Millie' };

	it('reads it, unless it is gone or the reader adds nobody', async () => {
		apiFetch.mockImplementation(async () => jsonResponse({ items: [draft] }));

		expect(await open(false, 'd-1')).toEqual({ isContractor: false, draft });
		expect(await open(false, 'd-2')).toEqual({ isContractor: false, draft: undefined });
		expect(await open(true, 'd-1')).toEqual({ isContractor: true });
		expect(apiFetch).toHaveBeenCalledTimes(2);
	});
});
