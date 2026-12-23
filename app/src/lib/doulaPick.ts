/**
 * A Client picks a Doula from the ones Staff show (#4289, ADR-0008). A pick
 * books nobody. The wire shape is `api/internal/doulapick`.
 */

import type { DoulapickChoice, DoulapickPick } from './bff.generated.js';
import { routeRequest } from './bffRoute.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { sendKeyed } from './keyedSend.js';

export type DoulaPick = DoulapickPick;
export type DoulaChoice = DoulapickChoice;

const PICK = 'PUT /api/portal/engagements/{engagementId}/doula-pick' as const;

export async function pickDoula(fetcher: Fetcher, engagementId: string, id: string): Promise<void> {
	const response = await sendKeyed(fetcher, routeRequest(PICK, { engagementId }), { id });
	if (!response.ok) throw await refusalError(response);
}

/**
The heading: what is asked, or who was picked. Where the picked Doula is no longer available it asks again, if there is anybody left to pick.
*/
export function pickHeading(pick: DoulaPick): string {
	const picked = pick.doulas.find((doula) => doula.isPicked);
	const isAsked = !picked?.isAvailable && pick.doulas.some((doula) => doula.isAvailable);
	return picked && !isAsked ? `You picked ${firstNameOf(picked)}` : 'Pick your doula';
}

export function firstNameOf(doula: Pick<DoulaChoice, 'name'>): string {
	return doula.name.split(' ', 1)[0]!;
}
