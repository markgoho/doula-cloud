import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	assigneeBlock,
	assigneeStatus,
	attachableDoulaOptions,
	CONTRACTOR_WITHOUT_ACCEPTED_OFFER,
	doulaOptions,
	doulasOf,
	loadVisitAssignees,
	loadVisitAssigneesOrNone,
	birthAdditionLine,
	birthAdditionLines,
	newVisitAssignee,
	newVisitRefusal,
	visitAssigneeOptions,
	endSessions,
	loadInvitation,
	loadMembershipHistory,
	loadStaff,
	loadWorkStateHistory,
	removeMember,
	revokeInvitation,
	updateInvitation,
	updateMembership,
	type StaffSummary,
	type VisitAssignee
} from './staff.js';
import { jsonResponse as response } from './testResponse.js';

describe('loadStaff', () => {
	it('fetches the practice staff path with no query on the first page', async () => {
		const roster = {
			members: [
				{
					staffId: 'staff-1',
					name: 'Anne-Marie Ochieng-Whitfield',
					email: 'anne-marie@example.test',
					roles: ['owner'],
					employmentType: 'employee',
					workState: 'NY',
					workStateReportedAt: '2026-01-01T00:00:00Z'
				}
			],
			invitations: { items: [], hasMore: false }
		};
		const fetcher = vi.fn().mockResolvedValue(response(roster));

		const result = await loadStaff(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/staff');
		expect(result).toEqual(roster);
	});

	it('carries a later page’s cursor on the query string', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response({ members: [], invitations: { items: [], hasMore: false } }));

		await loadStaff(fetcher, 'practice-1', 'cursor-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/staff?cursor=cursor-1');
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('Server rejected the Staff list request', 500));

		await expect(loadStaff(fetcher, 'practice-1')).rejects.toThrow(
			'Server rejected the Staff list request'
		);
	});
});

describe('loadInvitation', () => {
	const later = { invitationId: 'invitation-2', address: 'dana@example.test' };
	const pages = () =>
		vi
			.fn()
			.mockResolvedValueOnce(
				response({ members: [], invitations: { items: [{ invitationId: 'invitation-1' }], hasMore: true, nextCursor: 'cursor-1' } })
			)
			.mockResolvedValueOnce(response({ members: [], invitations: { items: [later], hasMore: false } }));

	it('follows the cursor to the page that holds the invitation', async () => {
		const fetcher = pages();

		await expect(loadInvitation(fetcher, 'practice-1', 'invitation-2')).resolves.toEqual(later);
		expect(fetcher).toHaveBeenLastCalledWith('/api/practices/practice-1/staff?cursor=cursor-1');
	});

	it('throws when no page holds it', async () => {
		await expect(loadInvitation(pages(), 'practice-1', 'invitation-3')).rejects.toThrow(
			'This invitation has been accepted or revoked, so you cannot change it.'
		);
	});
});

describe('updateInvitation', () => {
	it('sends the roles and employment type to the invitation', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({}));

		await updateInvitation(fetcher, 'practice-1', 'invitation-1', ['doula'], 'contractor');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/staff/invitations/invitation-1/membership', {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ roles: ['doula'], employmentType: 'contractor' })
		});
	});

	it('throws with the refusal', async () => {
		const message = 'This invitation has been revoked, so you cannot change it.';
		const fetcher = vi.fn().mockResolvedValue(response(message, 409));

		await expect(updateInvitation(fetcher, 'practice-1', 'invitation-1', ['doula'], 'contractor')).rejects.toThrow(message);
	});
});

describe('loadWorkStateHistory', () => {
	it('fetches the member’s history path with no query on the first page', async () => {
		const history = {
			memberSince: '2026-08-01T00:00:00Z',
			items: [{ eventId: 'event-1', workState: 'NY', createdAt: '2026-08-28T12:00:00Z' }],
			hasMore: false
		};
		const fetcher = vi.fn().mockResolvedValue(response(history));

		const result = await loadWorkStateHistory(fetcher, 'practice-1', 'staff-1');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/staff/staff-1/work-state-history'
		);
		expect(result).toEqual(history);
	});

	it('carries a later page’s cursor on the query string', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response({ memberSince: '2026-08-01T00:00:00Z', items: [], hasMore: false }));

		await loadWorkStateHistory(fetcher, 'practice-1', 'staff-1', 'cursor-1');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/staff/staff-1/work-state-history?cursor=cursor-1'
		);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('Failed to load work state history', 500));

		await expect(loadWorkStateHistory(fetcher, 'practice-1', 'staff-1')).rejects.toThrow(
			'Failed to load work state history'
		);
	});
});

describe('loadMembershipHistory', () => {
	it('fetches the member’s membership-history path with no query on the first page', async () => {
		const history = {
			items: [
				{
					eventId: 'event-1',
					action: 'joined',
					actorName: 'Renata Alvarez',
					roles: ['doula'],
					employmentType: 'employee',
					createdAt: '2026-08-28T12:00:00Z'
				}
			],
			hasMore: false
		};
		const fetcher = vi.fn().mockResolvedValue(response(history));

		const result = await loadMembershipHistory(fetcher, 'practice-1', 'staff-1');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/staff/staff-1/membership-history'
		);
		expect(result).toEqual(history);
	});

	it('carries a later page’s cursor on the query string', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [], hasMore: false }));

		await loadMembershipHistory(fetcher, 'practice-1', 'staff-1', 'cursor-1');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/staff/staff-1/membership-history?cursor=cursor-1'
		);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('Failed to load membership history', 500));

		await expect(loadMembershipHistory(fetcher, 'practice-1', 'staff-1')).rejects.toThrow(
			'Failed to load membership history'
		);
	});
});

describe('updateMembership', () => {
	it('PATCHes the roles and employment type together', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({}));

		await updateMembership(fetcher, 'practice-1', 'staff-1', ['doula', 'admin'], 'contractor');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/staff/staff-1/membership', {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ roles: ['doula', 'admin'], employmentType: 'contractor' })
		});
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response('a practice must keep at least one Owner', 409));

		await expect(
			updateMembership(fetcher, 'practice-1', 'staff-1', [], 'employee')
		).rejects.toThrow('a practice must keep at least one Owner');
	});
});

describe('removeMember', () => {
	it('DELETEs the membership, confirmed', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({}));

		await removeMember(fetcher, 'practice-1', 'staff-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/staff/staff-1/membership', {
			method: 'DELETE',
			headers: { 'X-Confirmed': 'true' }
		});
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response('a practice must keep at least one Owner', 409));

		await expect(removeMember(fetcher, 'practice-1', 'staff-1')).rejects.toThrow(
			'a practice must keep at least one Owner'
		);
	});
});

describe('revokeInvitation', () => {
	it('POSTs the revoke path, confirmed', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({}));

		await revokeInvitation(fetcher, 'practice-1', 'invitation-1');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/staff/invitations/invitation-1/revoke',
			{ method: 'POST', headers: { 'X-Confirmed': 'true' } }
		);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response('no pending invitation found at this practice', 404));

		await expect(revokeInvitation(fetcher, 'practice-1', 'invitation-1')).rejects.toThrow(
			'no pending invitation found at this practice'
		);
	});
});

describe('endSessions', () => {
	it('DELETEs the member’s sessions, confirmed', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({}));

		await endSessions(fetcher, 'practice-1', 'staff-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/staff/staff-1/sessions', {
			method: 'DELETE',
			headers: { 'X-Confirmed': 'true' }
		});
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('Failed to end sessions', 500));

		await expect(endSessions(fetcher, 'practice-1', 'staff-1')).rejects.toThrow(
			'Failed to end sessions'
		);
	});
});


// One roster row, with only the three fields `doulasOf` reads spelled
// out per case -- at the outer scope because eslint's
// unicorn/consistent-function-scoping asks for it there.
function member(staffId: string, name: string, roles: string[], employmentType: StaffSummary['employmentType']): StaffSummary {
	return {
		staffId,
		name,
		email: `${staffId}@example.test`,
		roles,
		employmentType,
		workState: 'NY',
		workStateReportedAt: '2026-01-01T00:00:00Z',
		hasNpi: false
	};
}

describe('doulasOf', () => {
	const roster = {
		members: [
			member('staff-1', 'Maya Oyelaran-Fitzgerald', ['doula'], 'contractor'),
			member('staff-2', 'Ada Brennan', ['owner'], 'employee'),
			member('staff-3', 'Bess Nakamura-Oduya', ['admin', 'doula'], 'employee')
		],
		invitations: { items: [], hasMore: false }
	};

	it('keeps only the roster members holding the Doula role', () => {
		expect(doulasOf(roster)).toEqual([
			{ staffId: 'staff-1', name: 'Maya Oyelaran-Fitzgerald', employmentType: 'contractor' },
			{ staffId: 'staff-3', name: 'Bess Nakamura-Oduya', employmentType: 'employee' }
		]);
	});
});

describe('doulaOptions', () => {
	// Keyed on the staff id, never on the name: two Doulas at one agency
	// can share a name, and keying on the word would silently narrow to
	// the wrong person.
	it('pairs each staff id with the name shown for it', () => {
		expect(
			doulaOptions([
				{ staffId: 'staff-1', name: 'Maya Oyelaran-Fitzgerald', employmentType: 'contractor' },
				{ staffId: 'staff-9', name: 'Maya Oyelaran-Fitzgerald', employmentType: 'employee' }
			])
		).toEqual([
			{ value: 'staff-1', label: 'Maya Oyelaran-Fitzgerald' },
			{ value: 'staff-9', label: 'Maya Oyelaran-Fitzgerald' }
		]);
	});

	// #909's two axes, and the order they run in. Both Visit pickers are
	// built from this one function, so the create rule and the reassign
	// rule cannot drift apart.
	describe('narrowed for one Visit picker (#909)', () => {
		const roster = [
			{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', employmentType: 'employee' },
			{ staffId: 'staff-2', name: 'Jordan Reyes', employmentType: 'contractor' },
			{ staffId: 'staff-3', name: 'Kanyakumari Balasubramanian', employmentType: 'employee' }
		];

		it('puts the caller first and marks the option as hers', () => {
			expect(doulaOptions(roster, { callerStaffId: 'staff-2' })).toEqual([
				{ value: 'staff-2', label: 'Jordan Reyes (you)' },
				{ value: 'staff-1', label: 'Anne-Marie Ochieng-Whitfield' },
				{ value: 'staff-3', label: 'Kanyakumari Balasubramanian' }
			]);
		});

		// An Owner or Admin who holds no Doula role is not on this list at
		// all, so nothing is marked and nothing is hoisted -- she answers
		// the question herself.
		it('marks nothing when the caller is not on the roster', () => {
			expect(doulaOptions(roster, { callerStaffId: 'staff-bookkeeper' })).toEqual(
				doulaOptions(roster)
			);
		});

		// Reassigning a Visit to the person who already holds it is a move
		// that did not happen, with an activity entry to say it did.
		it('leaves out the Staff member the Visit is already assigned to', () => {
			expect(doulaOptions(roster, { currentAssigneeStaffId: 'staff-2' })).toEqual([
				{ value: 'staff-1', label: 'Anne-Marie Ochieng-Whitfield' },
				{ value: 'staff-3', label: 'Kanyakumari Balasubramanian' }
			]);
		});

		it('offers the caller as a reassignment target when the Visit is not already hers', () => {
			expect(
				doulaOptions(roster, { callerStaffId: 'staff-3', currentAssigneeStaffId: 'staff-1' })
			).toEqual([
				{ value: 'staff-3', label: 'Kanyakumari Balasubramanian (you)' },
				{ value: 'staff-2', label: 'Jordan Reyes' }
			]);
		});

		// Exclusion runs before marking, deliberately: a caller this picker
		// cannot offer must not be marked or hoisted either, which is also
		// what lets a further exclusion compose with this one.
		it('does not mark or hoist a caller the Visit is already assigned to', () => {
			expect(
				doulaOptions(roster, { callerStaffId: 'staff-1', currentAssigneeStaffId: 'staff-1' })
			).toEqual([
				{ value: 'staff-2', label: 'Jordan Reyes' },
				{ value: 'staff-3', label: 'Kanyakumari Balasubramanian' }
			]);
		});

		// The Practice-wide schedule's Doula filter asks nothing about a
		// Visit, so it passes no context and gets the plain list.
		it('leaves the list alone when no context is given', () => {
			expect(doulaOptions(roster)).toEqual([
				{ value: 'staff-1', label: 'Anne-Marie Ochieng-Whitfield' },
				{ value: 'staff-2', label: 'Jordan Reyes' },
				{ value: 'staff-3', label: 'Kanyakumari Balasubramanian' }
			]);
		});
	});
});

/*
 * #911. The Practice-wide roster cannot answer "may she be named on a
 * Visit *here*", so the pickers offered names the BFF then refused with a
 * 400. These four cover the Engagement-scoped read that replaced it and
 * the three derivations the two pickers share.
 */
const nameableEmployee: VisitAssignee = {
	staffId: 'staff-1',
	name: 'Bess Nakamura-Oduya',
	employmentType: 'employee',
	nameable: true
};
const unattachedContractor: VisitAssignee = {
	staffId: 'staff-2',
	name: 'Maya Oyelaran-Fitzgerald',
	employmentType: 'contractor',
	nameable: false,
	reason: CONTRACTOR_WITHOUT_ACCEPTED_OFFER
};

describe('loadVisitAssignees', () => {
	it('asks the Engagement, not the Practice roster, and unwraps the envelope', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ items: [nameableEmployee] }));

		expect(await loadVisitAssignees(fetcher, 'practice-1', 'engagement-1')).toEqual([
			nameableEmployee
		]);
		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/engagement-1/visit-assignees'
		);
	});

	// A refusal is an absence, an outage is an error.
	it('answers undefined when the read refuses, and throws when it fails', async () => {
		const refused = vi.fn().mockResolvedValue(response('not permitted to read this', 403));
		expect(await loadVisitAssigneesOrNone(refused, 'practice-1', 'engagement-1')).toBeUndefined();

		const broken = vi.fn().mockResolvedValue(response('the database is down', 500));
		await expect(loadVisitAssigneesOrNone(broken, 'practice-1', 'engagement-1')).rejects.toThrow(
			'the database is down'
		);
	});

	it('throws a 403 that is not about a role', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ code: 'PRACTICE_PENDING_DELETION', message: 'This Practice is being deleted' }, 403));

		await expect(loadVisitAssigneesOrNone(fetcher, 'practice-1', 'engagement-1')).rejects.toThrow('This Practice is being deleted');
	});

	it('answers undefined when the session has expired', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('sign in again', 401));

		expect(await loadVisitAssigneesOrNone(fetcher, 'practice-1', 'engagement-1')).toBeUndefined();
	});

	// A dropped connection rejects with a TypeError carrying no status at
	// all, which is the case a bare `catch {}` used to swallow.
	it('throws when the read never reaches the BFF', async () => {
		const fetcher = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

		await expect(loadVisitAssigneesOrNone(fetcher, 'practice-1', 'engagement-1')).rejects.toThrow('Failed to fetch');
	});
});

// #2230: who an Owner or an Admin can put on this Engagement without an
// Offer -- the people the BFF names nameable, less the ones already on
// it, with her own row first and marked.
describe('attachableDoulaOptions', () => {
	const caller: VisitAssignee = { staffId: 'staff-3', name: 'Renata Alvarez', employmentType: 'employee', nameable: true };

	it('offers who can be put on, the caller first, and leaves out a contractor and anyone already on it', () => {
		expect(
			attachableDoulaOptions([nameableEmployee, unattachedContractor, caller], {
				attachedStaffIds: [],
				callerStaffId: 'staff-3'
			})
		).toEqual([
			{ value: 'staff-3', label: 'Renata Alvarez (you)' },
			{ value: 'staff-1', label: 'Bess Nakamura-Oduya' }
		]);
		expect(
			attachableDoulaOptions([nameableEmployee, caller], { attachedStaffIds: ['staff-1'], callerStaffId: 'staff-3' })
		).toEqual([{ value: 'staff-3', label: 'Renata Alvarez (you)' }]);
	});
});

const ZONE = 'America/New_York';

describe('assigneeStatus', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it.each([
		{ given: 'a Doula who can be named', change: { nameable: true, reason: undefined }, status: '' },
		{ given: 'a contractor who was never on the work', change: {}, status: 'no accepted Offer' },
		{ given: 'a contractor the Practice removed', change: { reason: 'contractor_removed', endedOn: '2026-12-22' }, status: 'removed Dec 22' },
		{ given: 'a contractor removed last year', change: { reason: 'contractor_removed', endedOn: '2025-12-22' }, status: 'removed Dec 22, 2025' },
		{ given: 'a contractor whose work ended another way', change: { reason: 'contractor_work_ended', endedOn: '2026-11-02' }, status: 'work ended Nov 2' }
	] as const)('says "$status" of $given', ({ change, status }) => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T15:00:00Z') });
		expect(assigneeStatus({ ...unattachedContractor, ...change }, ZONE)).toBe(status);
	});
});

describe('visitAssigneeOptions', () => {
	// Nobody is dropped, and the one who cannot be named says so in her own
	// label -- text, so a person listening to the picker is told too.
	it('keeps everybody, marking the ones with no accepted Offer', () => {
		expect(visitAssigneeOptions([nameableEmployee, unattachedContractor], ZONE)).toEqual([
			{ value: 'staff-1', label: 'Bess Nakamura-Oduya' },
			{ value: 'staff-2', label: 'Maya Oyelaran-Fitzgerald (no accepted Offer)' }
		]);
	});

	// One derivation, three axes (#909 + #911): the current assignee is
	// excluded, the caller is hoisted and marked "(you)", and what is left
	// carries this Engagement's own marking. Exclusion first, so a person
	// filtered out is never marked either way.
	it("composes with #909's caller and current-assignee axes, in that order", () => {
		const excluded = { ...nameableEmployee, staffId: 'staff-3', name: 'Ada Brennan' };
		expect(
			visitAssigneeOptions([excluded, unattachedContractor, nameableEmployee], ZONE, {
				callerStaffId: 'staff-1',
				currentAssigneeStaffId: 'staff-3'
			})
		).toEqual([
			{ value: 'staff-1', label: 'Bess Nakamura-Oduya (you)' },
			{ value: 'staff-2', label: 'Maya Oyelaran-Fitzgerald (no accepted Offer)' }
		]);
	});
});

const secondEmployee: VisitAssignee = { staffId: 'staff-3', name: 'Cleo Ng', employmentType: 'employee', nameable: true };

describe('newVisitAssignee', () => {
	const several = [nameableEmployee, secondEmployee, unattachedContractor];

	it('asks a plain Doula nothing and sends no one', () => {
		expect(newVisitAssignee(undefined, 'staff-1', [], ZONE)).toEqual({ options: [], isAsked: false, standing: '' });
	});

	it('answers with the one Doula a solo Practice has, without asking', () => {
		expect(newVisitAssignee([nameableEmployee], 'staff-1', [], ZONE)).toEqual({
			options: [{ value: 'staff-1', label: 'Bess Nakamura-Oduya (you)' }],
			isAsked: false,
			standing: 'staff-1'
		});
	});

	it('asks when the one Doula cannot be named, standing on nobody', () => {
		expect(newVisitAssignee([unattachedContractor], 'staff-9', [], ZONE)).toMatchObject({ isAsked: true, standing: '' });
	});

	// #2420, #4502: the birth's own Doula, never merely the reader.
	it.each([
		{ given: 'nobody on the birth', onBirth: [], caller: 'staff-1', standing: '' },
		{ given: 'one colleague on the birth', onBirth: ['staff-3'], caller: 'staff-1', standing: 'staff-3' },
		{ given: 'one Doula on the birth and a reader who is no Doula', onBirth: ['staff-3'], caller: 'staff-9', standing: 'staff-3' },
		{ given: 'the reader one of several', onBirth: ['staff-3', 'staff-1'], caller: 'staff-1', standing: 'staff-1' },
		{ given: 'several without the reader', onBirth: ['staff-3', 'staff-1'], caller: 'staff-9', standing: '' },
		{ given: 'a Doula on the birth who cannot be named', onBirth: [unattachedContractor.staffId], caller: 'staff-1', standing: '' }
	])('stands on "$standing" with $given', ({ onBirth, caller, standing }) => {
		expect(newVisitAssignee(several, caller, onBirth, ZONE)).toMatchObject({ isAsked: true, standing });
	});
});

describe('birthAdditionLine', () => {
	const birth = { onBirth: ['staff-3'], assignees: [nameableEmployee, secondEmployee, unattachedContractor], callerStaffId: 'staff-9', doesCallerJoin: true };

	it.each([
		{ given: 'a Doula on the birth', staffId: 'staff-3', change: {}, line: '' },
		{ given: 'a colleague who is not', staffId: 'staff-1', change: {}, line: 'Adds Bess Nakamura-Oduya to this birth' },
		{ given: 'somebody who cannot be named', staffId: unattachedContractor.staffId, change: {}, line: '' },
		{ given: 'somebody no list holds', staffId: 'staff-1', change: { assignees: undefined }, line: '' },
		{ given: 'the reader by name', staffId: 'staff-9', change: {}, line: 'Adds you to this birth' },
		{ given: 'the reader by saying nobody', staffId: '', change: {}, line: 'Adds you to this birth' },
		{ given: 'a reader a Visit would not attach', staffId: '', change: { doesCallerJoin: false }, line: '' }
	])('says "$line" for $given', ({ staffId, change, line }) => {
		expect(birthAdditionLine(staffId, { ...birth, ...change })).toBe(line);
	});

	it('names each person once across several Visits', () => {
		expect(birthAdditionLines(['staff-1', 'staff-3', 'staff-1'], birth)).toEqual(['Adds Bess Nakamura-Oduya to this birth']);
	});
});

describe('newVisitRefusal', () => {
	const assignees = [nameableEmployee, unattachedContractor];

	it('refuses nothing for a reader who names no one', () => {
		expect(newVisitRefusal(undefined, '', true)).toBe('');
	});

	it('asks for a choice only once a save was tried', () => {
		expect(newVisitRefusal(assignees, '', false)).toBe('');
		expect(newVisitRefusal(assignees, '', true)).toBe('Select who this Visit is for');
	});

	it('refuses somebody this Engagement cannot admit', () => {
		expect(newVisitRefusal(assignees, 'staff-1', false)).toBe('');
		expect(newVisitRefusal(assignees, 'staff-2', false)).toBe(assigneeBlock(assignees, 'staff-2'));
	});
});

describe('assigneeBlock', () => {
	const assignees = [nameableEmployee, unattachedContractor];

	// The hard block, with the act that lifts it -- GOV.UK's rule that an
	// error says what is wrong and what to do about it.
	it('refuses a person this Engagement cannot admit, naming the remedy', () => {
		expect(assigneeBlock(assignees, 'staff-2')).toBe(
			'Maya Oyelaran-Fitzgerald has no accepted Offer for this work. Select another Doula, or choose Maya once an Offer is accepted.'
		);
	});

	it.each([
		{ reason: 'contractor_removed', block: 'Maya Oyelaran-Fitzgerald was removed from this work. Select another Doula, or choose Maya once a new Offer is accepted.' },
		{ reason: 'contractor_work_ended', block: 'Maya Oyelaran-Fitzgerald is no longer on this work. Select another Doula, or choose Maya once a new Offer is accepted.' }
	] as const)('says what is true of $reason', ({ reason, block }) => {
		expect(assigneeBlock([{ ...unattachedContractor, reason, endedOn: '2026-12-22' }], 'staff-2')).toBe(block);
	});

	it('refuses nothing for a person who can be named, or for no choice at all', () => {
		expect(assigneeBlock(assignees, 'staff-1')).toBe('');
		expect(assigneeBlock(assignees, '')).toBe('');
	});

	// Lenient on a reason this build does not recognize, for the reason
	// `roleLabel` gives: the choice is still blocked, and the screen still
	// says so, rather than being thrown away over a word.
	it('still blocks, in plainer words, on a reason it does not recognize', () => {
		expect(
			assigneeBlock([{ ...unattachedContractor, reason: 'some_future_rule' as VisitAssignee['reason'] }], 'staff-2')
		).toBe("Maya Oyelaran-Fitzgerald can't go on a Visit for this work yet. Select another Doula.");
	});
});
