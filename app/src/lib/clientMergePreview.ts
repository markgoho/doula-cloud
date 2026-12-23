/**
 * What joining two records would do, read before it is done (ADR-0017's
 * amendment: every change is listed before it is applied; ADR-0040; #2754).
 * The BFF plans the join by the same code the join runs. The kept record's
 * values stay and the closed record fills only a blank (`fold` in
 * api/internal/client/merge.go); the plan carries the folded result and not
 * the closed record's own value, so the join page reads both records to name
 * a value that is not kept.
 */

import type { MergePreview } from './clientDetail.js';
import { refusalError } from './formErrors.js';
import type { Fetcher } from './fetcher.js';
import { readRoute, routePath } from './bffRoute.js';

export async function loadMergePreview(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	otherClientId: string
): Promise<MergePreview> {
	const route = 'GET /api/practices/{practiceId}/clients/{clientId}/merge-preview';
	const response = await fetcher(routePath(route, { practiceId, clientId }, new URLSearchParams({ other: otherClientId })));
	if (!response.ok) throw await refusalError(response);
	return readRoute(route, response);
}

function count(n: number, one: string, many: string): string {
	return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/**
 * What moves to the record that is kept, in words: nothing is listed that
 * is zero, and a record with nothing to move says so. A join that is done
 * also names the invitation it withdrew (`isNamingWithdrawn`); the page that
 * reads the plan says that in a notice of its own.
 */
export function movedWords(moves: MergePreview['moves'], { isNamingWithdrawn = false } = {}): string {
	const parts = [
		moves.engagements > 0 ? count(moves.engagements, 'piece of care', 'pieces of care') : '',
		moves.engagementRequests > 0 ? count(moves.engagementRequests, 'request', 'requests') : '',
		moves.consultationRequests > 0 ? count(moves.consultationRequests, 'consultation request', 'consultation requests') : '',
		moves.portalAccounts > 0 ? count(moves.portalAccounts, 'portal sign-in', 'portal sign-ins') : '',
		moves.notes > 0 ? count(moves.notes, 'note', 'notes') : '',
		moves.telehealthConsents > 0 ? 'telehealth consent' : '',
		moves.writtenRecommendations > 0 ? 'written recommendation' : '',
		isNamingWithdrawn && moves.revokedInvitations > 0
			? count(moves.revokedInvitations, 'invitation to sign in withdrawn', 'invitations to sign in withdrawn')
			: ''
	].filter(Boolean);
	return parts.length > 0 ? parts.join(', ') : 'None';
}
