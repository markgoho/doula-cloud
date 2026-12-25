import type { EngagementSummary } from './engagementDetail.js';
import { clientSignInText, hasAcceptedPortalInvite } from './portalInvite.js';

/**
 * Why no Practice Notification reaches this Client, in a few words, or
 * `undefined` where one does.
 */
export function whyNotEmailed(engagement: EngagementSummary): string | undefined {
	if (!engagement.clientHasEmail) return 'No email address on file';
	const signIn = {
		portalInviteStatus: engagement.clientPortalInviteStatus,
		portalInviteDelivery: engagement.clientPortalInviteDelivery,
		emailSuppressed: engagement.clientEmailSuppressed
	};
	if (!hasAcceptedPortalInvite(signIn)) return `Client sign-in: ${clientSignInText(signIn)}`;
	return engagement.clientEmailSuppressed ? 'The email address is blocked' : undefined;
}

/**
 * `whyNotEmailed` as a check page's Email row says it.
 */
export function noClientEmailReason(engagement: EngagementSummary): string | undefined {
	const why = whyNotEmailed(engagement);
	return why && `None. ${why}`;
}
