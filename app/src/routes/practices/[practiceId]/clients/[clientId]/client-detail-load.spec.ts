import { describe, expect, it } from 'vitest';
import { loadAs, loadEvent } from '#testing/loadEvent.js';
import { load } from './+page.js';

const loadFor = (session: Record<string, unknown>) => loadAs(session, (parent) => load(loadEvent(load, { parent })));

// #465, mirroring clients-list-load.spec.ts (#539): every branch of the
// predicates themselves lives in #lib/roles.spec.ts, so this route's own
// `load` only has to prove the wiring: it reads the ancestor layout's
// already-resolved Membership through `parent()`.
describe('clients/[clientId]/+page.ts load (#465, #691)', () => {
	it("derives the contractor gate from the ancestor layout's Membership", async () => {
		const { parent, result } = await loadFor({ roles: ['doula'], isContractor: true });

		expect(parent).toHaveBeenCalled();
		expect(result).toEqual({ isContractor: true, isOwner: false, hasSecondFactor: true });
	});

	it('flags isOwner for an Owner (#691)', async () => {
		const { result } = await loadFor({ roles: ['owner'], isContractor: false });

		expect(result).toEqual({ isContractor: false, isOwner: true, hasSecondFactor: true });
	});

	// #1532: erasing a Client needs a second factor, and the screen says so
	// before she tries. Only a session that says `false` lacks one.
	it('clears hasSecondFactor for a session with no second factor (#1532)', async () => {
		const { result } = await loadFor({ roles: ['owner'], isContractor: false, secondFactor: false });

		expect(result).toEqual({ isContractor: false, isOwner: true, hasSecondFactor: false });
	});
});
