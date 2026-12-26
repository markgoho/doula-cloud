import type { EngagementSummary } from '#lib/engagementDetail.js';
import type { PracticeSession } from '../../+layout.js';
import { practiceSession } from '../../../../routeFixture.js';

/**
What an Engagement sub-page's `data` holds: the summary its `load` reads,
and the session the Practice layout adds. A fixture spreads it and says
only what its own screen turns on.
*/
export const engagementSummary: EngagementSummary & { session: PracticeSession } = {
	...practiceSession(['owner', 'doula']),
	engagementId: 'engagement-1',
	clientId: 'client-1',
	clientName: 'Anne-Marie',
	clientDisplayName: 'Anne-Marie Ochieng-Whitfield',
	status: 'active',
	createdAt: '2026-08-01T00:00:00Z',
	kind: 'birth',
	dueDate: '2027-03-01',
	offersBirthPlanToStart: false,
	offersBirthPlan: true,
	statusMoves: ['completed'],
	clientEmailSuppressed: false,
	clientHasEmail: true,
	clientHasPhone: false,
	clientStanding: 'live',
	clientPortalInviteStatus: 'accepted',
	clientsCanPay: true,
	doulas: [],
	canAttachSelf: false,
	canAddDoulas: false,
	hasDoulaFees: false,
	hasCarePlan: false,
	hasBirthPlan: false,
	hasContract: false,
	hasVisits: false,
	hasMessages: false,
	hasInvoices: false,
	hasOffers: false,
	hasHours: false,
	careWeeks: 6
};
