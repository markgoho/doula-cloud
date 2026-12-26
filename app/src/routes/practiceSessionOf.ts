import type { BffRoutes } from '#lib/bff.generated.js';
import type { Membership, SessionInfo } from '#lib/landing.js';
import type { PracticeSession } from './practices/[practiceId]/+layout.js';

/**
The Practice session, from what the service answered about `practiceId`.
*/
export function practiceSessionOf(
	practiceId: string,
	body: BffRoutes['GET /api/practices/{practiceId}/session']
): PracticeSession {
	return {
		practiceId,
		staffId: body.staffId,
		practiceName: body.practiceName,
		roles: body.roles,
		isContractor: body.isContractor,
		pendingDeletion: body.pendingDeletion,
		secondFactor: body.secondFactor,
		agreementDue: body.agreementDue,
		hasClients: body.hasClients,
		hasOtherDoulas: body.hasOtherDoulas,
		hasMultipleDoulas: body.hasMultipleDoulas,
		hasOtherStaff: body.hasOtherStaff,
		hasOtherOwnerOrAdmin: body.hasOtherOwnerOrAdmin,
		clientsCanPay: body.clientsCanPay,
		billingMode: body.billingMode,
		timezone: body.timezone,
		onCallChangesAt: body.onCallChangesAt,
		flags: body.flags
	};
}

/**
What a Membership says about its Practice, for a Practice session that could not be read. The facts only the
Practice session carries, such as `hasClients`, stay unset, and so draw as a session that has not said.
*/
export function sessionOfMembership(
	person: Pick<SessionInfo, 'staffId' | 'secondFactor'>,
	membership: Membership
): PracticeSession {
	return {
		practiceId: membership.practiceId,
		staffId: person.staffId,
		practiceName: membership.practiceName,
		roles: membership.roles,
		isContractor: membership.employmentType === 'contractor',
		secondFactor: person.secondFactor,
		timezone: membership.timezone,
		onCallChangesAt: membership.onCallChangesAt,
		flags: membership.flags
	};
}
