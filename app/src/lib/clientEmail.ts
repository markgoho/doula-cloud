import type { EngagementSummary } from './engagementDetail.js';
import { clientSignInText, hasAcceptedPortalInvite } from './portalInvite.js';

/**
 * Why the service sends this Client no Practice Notification, in the words a
 * check page says it, or `undefined` where it sends one.
 */
export function noClientEmailReason(engagement: EngagementSummary): string | undefined {
	if (!engagement.clientHasEmail) return 'None. No email address on file';
	const signIn = {
		portalInviteStatus: engagement.clientPortalInviteStatus,
		portalInviteDelivery: engagement.clientPortalInviteDelivery,
		emailSuppressed: engagement.clientEmailSuppressed
	};
	if (!hasAcceptedPortalInvite(signIn)) return `None. Client sign-in: ${clientSignInText(signIn)}`;
	return engagement.clientEmailSuppressed ? 'None. The email address is blocked' : undefined;
}
