/*
 * #1609 (ADR-0017): decides, before any intake question mounts, whether
 * this Staff member gets intake at all. Intake used to be reached only
 * through the search, whose own load sends a contractor Doula to the
 * door that explains (#501). Now the overview and the Clients list open
 * the name question directly while a Practice holds no Client record,
 * so intake needs the same gate. `CreateHandler` and RLS still refuse
 * her save; this only puts the door in front of a 403.
 *
 * Reads the Membership `practices/[practiceId]/+layout.ts` already
 * resolved (#835) through `parent()`, the same as `clients/+page.ts`
 * and `clients/search/+page.ts`.
 */
import { apiFetch } from '#lib/api.js';
import { DRAFT_QUERY, loadClientDrafts, type ClientDraft } from '#lib/clientDrafts.js';
import { isAmbientContractor } from '#lib/roles.js';
import type { LayoutLoad } from './$types';

export interface IntakeGate {
	isContractor: boolean;
	/**
	 * The unfinished form the address names (#1715), from "Continue" on the
	 * Clients list. Undefined for a new form, and for one saved or discarded since.
	 */
	draft?: ClientDraft | undefined;
}

export const load: LayoutLoad = async ({ parent, params, url, fetch }): Promise<IntakeGate> => {
	const { session } = await parent();
	const isContractor = isAmbientContractor(session);
	const draftId = url.searchParams.get(DRAFT_QUERY);
	if (isContractor || draftId === null) return { isContractor };
	const drafts = await loadClientDrafts((path, init) => apiFetch(path, init, fetch), params.practiceId);
	return { isContractor, draft: drafts.find(({ id }) => id === draftId) };
};
