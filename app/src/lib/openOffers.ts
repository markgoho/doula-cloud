import type { ApierrCode, StaffauthOpenOffer } from './bff.generated.js';
import { readRouteAlso } from './bffRoute.js';
import { kindLabel } from './engagementRequest.js';
import { errorsFromCause, refusalError, RefusalError, type ErrorLink } from './formErrors.js';
import type { RefusalMapper } from './formSubmission.svelte.js';

const OFFER_STILL_OPEN: ApierrCode = 'OFFER_STILL_OPEN';

type MembershipRoute =
	| 'PATCH /api/practices/{practiceId}/staff/{staffId}/membership'
	| 'PATCH /api/practices/{practiceId}/staff/invitations/{invitationId}/membership'
	| 'POST /api/practices/{practiceId}/staff/invitations'
	| 'DELETE /api/practices/{practiceId}/staff/{staffId}/membership'
	| 'POST /api/practices/{practiceId}/staff/invitations/{invitationId}/revoke';

/**
 * The refusal of a change that takes the Doula role, the Membership or the
 * invitation from someone who holds an open Offer, with the Offers to
 * withdraw first (#4124).
 */
export class OpenOffersRefusal extends RefusalError {
	readonly offers: readonly StaffauthOpenOffer[];

	constructor(refusal: RefusalError, offers: readonly StaffauthOpenOffer[]) {
		super(refusal.message, refusal.details, refusal.status, refusal.code);
		this.offers = offers;
	}
}

/**
 * Reads a refused change to the roster into the error to throw.
 */
export async function membershipRefusal(route: MembershipRoute, response: Response): Promise<RefusalError> {
	const refusal = await refusalError(response.clone());
	if (refusal.code !== OFFER_STILL_OPEN) return refusal;
	const { conflict } = await readRouteAlso(route, response);
	return new OpenOffersRefusal(refusal, conflict.offers);
}

/**
 * A link to each open Offer's Engagement, where `cause` is a refusal over
 * open Offers, and none for anything else.
 */
export function openOfferLinks(practiceId: string, cause: unknown): ErrorLink[] {
	if (!(cause instanceof OpenOffersRefusal)) return [];
	return cause.offers.map((offer) => ({
		href: `/practices/${practiceId}/engagements/${offer.engagementId}#offers`,
		label: `${offer.clientName}, ${kindLabel(offer.engagementKind)}`
	}));
}

/**
 * Puts a link to each open Offer's Engagement on the refusal, and leaves
 * every other refusal to `otherwise`.
 */
export function orOpenOffers(
	practiceId: string,
	fieldIds: Record<string, string>,
	otherwise: RefusalMapper
): RefusalMapper {
	return (refusal) => {
		if (!(refusal instanceof OpenOffersRefusal)) return otherwise(refusal);
		const links = openOfferLinks(practiceId, refusal);
		return errorsFromCause(refusal, fieldIds).map((error) => ({ ...error, links }));
	};
}
