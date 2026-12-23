import type { ApierrCode, StaffauthOpenOffer } from './bff.generated.js';
import { readRouteAlso } from './bffRoute.js';
import { kindLabel } from './engagementRequest.js';
import { errorsFromCause, refusalError, RefusalError } from './formErrors.js';
import { orThrownErrors, type RefusalMapper } from './formSubmission.svelte.js';

const OFFER_STILL_OPEN: ApierrCode = 'OFFER_STILL_OPEN';

type RolesRoute =
	| 'PATCH /api/practices/{practiceId}/staff/{staffId}/membership'
	| 'PATCH /api/practices/{practiceId}/staff/invitations/{invitationId}/membership'
	| 'POST /api/practices/{practiceId}/staff/invitations';

/**
 * The refusal of a change that takes the Doula role from someone who holds
 * an open Offer, with the Offers to withdraw first (#4124).
 */
export class OpenOffersRefusal extends RefusalError {
	readonly offers: readonly StaffauthOpenOffer[];

	constructor(refusal: RefusalError, offers: readonly StaffauthOpenOffer[]) {
		super(refusal.message, refusal.details, refusal.status, refusal.code);
		this.offers = offers;
	}
}

/**
 * Reads a refused change of roles into the error to throw.
 */
export async function rolesRefusal(route: RolesRoute, response: Response): Promise<RefusalError> {
	const refusal = await refusalError(response.clone());
	if (refusal.code !== OFFER_STILL_OPEN) return refusal;
	const { conflict } = await readRouteAlso(route, response);
	return new OpenOffersRefusal(refusal, conflict.offers);
}

/**
 * Puts a link to each open Offer's Engagement on the refusal, and leaves
 * every other refusal to `otherwise`.
 */
export function orOpenOffers(
	practiceId: string,
	fieldIds: Record<string, string>,
	otherwise: RefusalMapper = orThrownErrors(fieldIds)
): RefusalMapper {
	return (refusal) => {
		if (!(refusal instanceof OpenOffersRefusal)) return otherwise(refusal);
		const links = refusal.offers.map((offer) => ({
			href: `/practices/${practiceId}/engagements/${offer.engagementId}#offers`,
			label: `${offer.clientName}, ${kindLabel(offer.engagementKind)}`
		}));
		return errorsFromCause(refusal, fieldIds).map((error) => ({ ...error, links }));
	};
}
