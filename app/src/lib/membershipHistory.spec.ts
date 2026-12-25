import { describe, expect, it } from 'vitest';

import { membershipChangeSentence } from './membershipHistory.js';
import type { MembershipChange } from './staff.js';

/*
 * The whole point of these assertions is the words: #872's AC says roles
 * and employment type are named "in the team's words, not the stored
 * values", so every expectation below is a display word the stored value
 * had to be mapped to (#262's `roles.ts`).
 */

function change(overrides: Partial<MembershipChange>): MembershipChange {
	return {
		eventId: 'event-1',
		action: 'joined',
		actorName: 'Renata Alvarez',
		createdAt: '2026-08-28T12:00:00Z',
		...overrides
	};
}

describe('membershipChangeSentence', () => {
	// The employment type is parenthesized rather than appended to the
	// role list, because the two are different axes (ADR-0008): a flat
	// "Owner, Admin, Doula, Employee" reads as a fourth role.
	it('names what a person arrived as, keeping her roles and her employment type apart', () => {
		expect(
			membershipChangeSentence(
				change({ action: 'joined', roles: ['owner', 'admin', 'doula'], employmentType: 'employee' })
			)
		).toBe('Joined as Owner, Admin, Doula (Employee)');
	});

	it('reads a joining event missing its employment type as the half it has', () => {
		expect(membershipChangeSentence(change({ action: 'joined', roles: ['doula'] }))).toBe(
			'Joined as Doula'
		);
	});

	it('names both sides of a role change', () => {
		expect(
			membershipChangeSentence(
				change({ action: 'roles_changed', previousRoles: ['doula'], roles: ['admin', 'doula'] })
			)
		).toBe('Roles changed from Doula to Admin, Doula');
	});

	it.each([
		[{ color: 'bold-teal' }, 'Color changed from Automatic to Bold teal'],
		[{ previousColor: 'bold-teal' }, 'Color changed from Bold teal to Automatic'],
		[{ previousColor: 'sand', color: 'slate' }, 'Color changed from Sand to Slate']
	] as const)('names both sides of a color change', (colors, sentence) => {
		expect(membershipChangeSentence(change({ action: 'color_changed', ...colors }))).toBe(sentence);
	});

	it('names both sides of an employment-type change', () => {
		expect(
			membershipChangeSentence(
				change({
					action: 'employment_type_changed',
					previousEmploymentType: 'employee',
					employmentType: 'contractor'
				})
			)
		).toBe('Employment type changed from Employee to Contractor');
	});

	it('says plainly that a Membership ended', () => {
		expect(membershipChangeSentence(change({ action: 'removed', previousRoles: ['doula'] }))).toBe(
			'Removed from this Practice'
		);
	});

	it('says what an ended-sessions entry actually did', () => {
		expect(membershipChangeSentence(change({ action: 'sessions_ended' }))).toBe(
			'Signed out of every device'
		);
	});

	it('says that an NPI or certification changed, without the values', () => {
		expect(membershipChangeSentence(change({ action: 'credentials_changed' }))).toBe(
			'NPI or certification changed'
		);
	});

	it('says a picture was added, changed or removed, without the picture', () => {
		expect(membershipChangeSentence(change({ action: 'picture_added' }))).toBe('Picture added');
		expect(membershipChangeSentence(change({ action: 'picture_changed' }))).toBe('Picture changed');
		expect(membershipChangeSentence(change({ action: 'phone_added' }))).toBe('Phone number added');
		expect(membershipChangeSentence(change({ action: 'phone_changed' }))).toBe('Phone number changed');
		expect(membershipChangeSentence(change({ action: 'phone_removed' }))).toBe('Phone number removed');
		expect(membershipChangeSentence(change({ action: 'picture_removed' }))).toBe('Picture removed');
	});

	it('says that a Program enrollment or a Certification Statement date was recorded', () => {
		expect(membershipChangeSentence(change({ action: 'program_enrollment_recorded' }))).toBe('Program enrollment recorded');
		expect(membershipChangeSentence(change({ action: 'certification_statement_recorded' }))).toBe(
			'Certification Statement date recorded'
		);
		expect(membershipChangeSentence(change({ action: 'certification_statement_removed' }))).toBe('Certification Statement date removed');
	});

	it('says what a two-factor reset did', () => {
		expect(membershipChangeSentence(change({ action: 'second_factor_cleared' }))).toBe(
			'Two-factor authentication reset, and signed out of every device'
		);
	});

	/*
	 * An entry always carries the facts its own action moved -- the BFF
	 * omits a field only when it did not move -- so the three cases below
	 * are malformed rows rather than states the product produces. They
	 * are pinned anyway, and pinned as *rendering* rather than throwing,
	 * because a history is the last screen that should go down over a row
	 * it does not recognize: the same leniency `roleLabel` applies to a
	 * role it has no word for, applied one level up.
	 *
	 * What it falls back to is the action's own generic phrase, never a
	 * sentence with a hole in it -- "Roles changed from  to " would tell
	 * a reader two facts and both of them would be nothing.
	 */
	describe('a malformed entry', () => {
		it('renders a joining event carrying no roles as the half it has', () => {
			expect(membershipChangeSentence(change({ action: 'joined', employmentType: 'employee' }))).toBe(
				'Joined as Employee'
			);
		});

		it('renders a role change carrying neither side as the bare action', () => {
			expect(membershipChangeSentence(change({ action: 'roles_changed' }))).toBe('Roles changed');
		});

		it('renders an employment-type change carrying neither side as the bare action', () => {
			expect(membershipChangeSentence(change({ action: 'employment_type_changed' }))).toBe(
				'Employment type changed'
			);
		});
	});

	it('falls back to the generic phrase for an action this build has no words for', () => {
		expect(membershipChangeSentence(change({ action: 'something_new_happened' }))).toBe(
			'Something new happened'
		);
	});
});
