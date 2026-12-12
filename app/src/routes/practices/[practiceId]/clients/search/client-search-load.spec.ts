import { describe, expect, it } from 'vitest';
import { load } from './+page.js';
import { loadAs, loadEvent } from '#testing/loadEvent.js';

// #501, #539: every branch of the predicates themselves lives in
// #lib/roles.spec.ts. This route's own `load` only has to prove the
// wiring: it reads the ancestor layout's already-resolved Membership
// through `parent()`, rather than a second session fetch of its own.
describe('clients/search/+page.ts load (#501)', () => {
	it('keeps a contractor out of the search and the join', async () => {
		const { parent, result } = await loadAs({ roles: ['doula'], isContractor: true }, (read) => load(loadEvent(load, { parent: read })));

		expect(parent).toHaveBeenCalled();
		expect(result).toEqual({ isContractor: true, isOwner: false, canJoin: false });
	});

	it('clears the gate for an owner, who may also join two records', async () => {
		const { result } = await loadAs({ roles: ['owner'], isContractor: false }, (read) => load(loadEvent(load, { parent: read })));

		expect(result).toEqual({ isContractor: false, isOwner: true, canJoin: true });
	});
});
