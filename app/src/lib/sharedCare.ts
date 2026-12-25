/**
 * A Client shares their care with one other person (#4243, ADR-0083). The
 * wire shape is `api/internal/supportperson/client.go`.
 */

import type { PortalDetail, SupportpersonPerson, SupportpersonState } from './bff.generated.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import type { Properties as BadgeProperties } from '#lib/components/atoms/Badge.types.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { sendKeyed } from './keyedSend.js';

export const SHARE_CARE_HEADING = 'Share your care';

export type SharedWith = SupportpersonPerson;

export interface InviteInput {
	name: string;
	email: string;
	seesMessages: boolean;
}

const READ = 'GET /api/portal/engagements/{engagementId}/support-person' as const;
const INVITE = 'POST /api/portal/engagements/{engagementId}/support-person' as const;
const CHANGE = 'PUT /api/portal/engagements/{engagementId}/support-person' as const;
const REMOVE = 'DELETE /api/portal/engagements/{engagementId}/support-person' as const;

export async function loadSharedWith(fetcher: Fetcher, engagementId: string): Promise<SharedWith | undefined> {
	const response = await fetcher(routePath(READ, { engagementId }));
	if (!response.ok) throw await refusalError(response);
	const { person } = await readRoute(READ, response);
	return person;
}

export async function inviteToCare(fetcher: Fetcher, engagementId: string, input: InviteInput): Promise<SharedWith | undefined> {
	const response = await sendKeyed(fetcher, routeRequest(INVITE, { engagementId }), input);
	if (!response.ok) throw await refusalError(response);
	const { person } = await readRoute(INVITE, response);
	return person;
}

export async function shareMessages(fetcher: Fetcher, engagementId: string, canSeeMessages: boolean): Promise<SharedWith | undefined> {
	const response = await sendKeyed(fetcher, routeRequest(CHANGE, { engagementId }), { seesMessages: canSeeMessages });
	if (!response.ok) throw await refusalError(response);
	const { person } = await readRoute(CHANGE, response);
	return person;
}

export async function stopSharing(fetcher: Fetcher, engagementId: string): Promise<void> {
	const response = await sendKeyed(fetcher, routeRequest(REMOVE, { engagementId }));
	if (!response.ok) throw await refusalError(response);
}

export const SHARED_STATUS: Record<SupportpersonState, { label: string; variant: BadgeProperties['variant'] }> = {
	invited: { label: 'Invite sent', variant: 'neutral' },
	expired: { label: 'Invite expired', variant: 'warning' },
	accepted: { label: 'Can see your care', variant: 'success' }
};

const OPEN_PLACES = new Set([undefined, 'birth-plan', 'account', 'sign-in-address']);

export function firstNameOf(name: string): string {
	return name.trim().split(/\s+/, 1).join('');
}

/**
The name of the page about this care, for whoever is reading it: a person it is shared with reads whose it is. The first name alone, as the same words are a place in the phone's bar.
*/
export function careTitle(detail: Partial<Pick<PortalDetail, 'clientName' | 'supportAccess'>>): string {
	return detail.supportAccess && detail.clientName ? `${firstNameOf(detail.clientName)}'s care` : 'Your care';
}

/**
 * The pages of an Engagement a person it is shared with can open, by what
 * follows the Engagement's own address. Every other page is closed to that
 * person, a new one included; the BFF refuses its reads whatever is drawn.
 */
export function isOpenWhenShared(rest: string, access: NonNullable<PortalDetail['supportAccess']>): boolean {
	const place = rest.split('/').find(Boolean);
	return OPEN_PLACES.has(place) || (place === 'messages' && access.seesMessages);
}
