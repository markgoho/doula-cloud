import { describe, expect, it } from 'vitest';

import { describeActivityAction } from './activityLedger.js';
import { clientActivityPhrase, clientActivityPhrasedActions } from './clientRegister.js';

/*
 * #708's checks on the Client's own wording. Which actions need a phrase is
 * the type check's: the table is keyed by `ClientActivityAction`, written from
 * the Go catalog.
 */

const phrased = clientActivityPhrasedActions();

describe('what the Client register says (#708)', () => {
	it('says something other than the staff humanizer for every action', () => {
		// The defect itself, stated directly: a phrase that happens to
		// equal `describeActivityAction`'s output is the raw domain word
		// with its underscores taken out, which is what #708 is about.
		const jargon = phrased.filter(
			(action) => clientActivityPhrase(action) === describeActivityAction(action)
		);

		expect(jargon).toEqual([]);
	});

	it('still has invoice_payment_failed as its longest phrase', () => {
		// The Client-portal hub's own 320px sweep opens the disclosure on an
		// `invoice_payment_failed` row specifically, because that is the widest
		// string this column can be asked to lay out (ADR-0024/0025). A
		// longer phrase added here would quietly demote that sweep to
		// measuring an average case, so the choice is pinned rather than
		// left as a hand count in a comment.
		//
		// It was `contract_void_requested` (61 characters) until #1096 put
		// that action in the staffing set, which took its phrase out of the
		// register entirely. 39 characters is a real weakening of what the
		// sweep measures, and it is the honest one: the sweep measures the
		// true worst case, never a retired phrase kept alive for it.
		//
		// `invoice_payment_failed` (51 characters, #2224) took it from
		// `payment_reversed`; the hub's fixture carries a row of each.
		const byWidth = phrased.toSorted(
			(a, b) => clientActivityPhrase(b).length - clientActivityPhrase(a).length
		);

		expect(byWidth[0]).toBe('invoice_payment_failed');
	});

	it('never puts a team noun or a raw status value in a phrase', () => {
		// The same two bans `clientRegister.usage.spec.ts` holds over
		// `routes/portal/**`, applied to the phrases themselves -- that
		// gate walks `.svelte` files only, so a phrase written here would
		// slip past it entirely.
		const banned = /\b(Engagement|Plan Instance|Portal Account|Offer|Membership|Attachment)\b/;
		const offenses = phrased
			.map((action) => [action, clientActivityPhrase(action)] as const)
			.filter(([, phrase]) => banned.test(phrase));

		expect(offenses).toEqual([]);
	});
});

describe('clientActivityPhrase', () => {
	it('refuses an action the register does not hold, rather than printing it', () => {
		expect(() => clientActivityPhrase('some_new_action')).toThrow(
			'clientRegister: no Client wording for activity action "some_new_action"'
		);
	});
});
