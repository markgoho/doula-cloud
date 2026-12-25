import type { ApierrCode } from './bff.generated.js';
import { routeRequest } from './bffRoute.js';
import type { Fetcher } from './fetcher.js';
import { connectionOr, refusalMessage, RefusalError, SERVICE_PROBLEM } from './formErrors.js';

const EMAIL_NOT_VERIFIED: ApierrCode = 'EMAIL_NOT_VERIFIED';

/**
 * Whether a press was refused because the address is not verified.
 */
export function isUnverifiedRefusal(error: unknown): boolean {
	return error instanceof RefusalError && error.code === EMAIL_NOT_VERIFIED;
}

/** Sends the signed-in Staff member a new verification link. Answers the
 * sentence to show when it could not, or '' when the link is on its way. */
export async function requestVerificationLink(fetcher: Fetcher): Promise<string> {
	try {
		const response = await fetcher(...routeRequest('POST /api/staff/verify-email/request', {}));
		return response.ok ? '' : await refusalMessage(response);
	} catch (error) {
		return connectionOr(error, SERVICE_PROBLEM);
	}
}
