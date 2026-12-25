/*
 * #539 (ADR-0017): decides, before the Clients list ever mounts, whether
 * this Staff member is a contractor Doula holding neither the owner nor
 * the admin role. She sees no "Find or add a Client" control -- she
 * originates nothing at a Practice she contracts for -- and, if her list
 * is empty, an extra line points her to #501's explain-only door instead.
 *
 * Reads the Membership `practices/[practiceId]/+layout.ts` already
 * resolved (#835) through `parent()`, rather than a second
 * `/api/practices/${practiceId}/session` fetch of its own -- the read
 * `#lib/roles.js`'s predicates decide against is one query per
 * navigation, not one per page.
 *
 * #1609 (ADR-0017's amendment of 2026-10-02): it also decides where the
 * header link goes. While the Practice holds no Client record there is
 * nobody to search for, so the link opens the name question; from the
 * first Client on it opens the search. The test is the count of records
 * read with `all=true` -- `hasAnyClient`, the same read the overview
 * makes -- never the rows on the screen, because the list's default
 * filter is Clients in care and a Practice whose only Client is not yet in
 * care, or was erased, still holds a record. Read here, so a hovered link
 * starts it, and handed over unawaited (#2249), so a click changes screen
 * at once; the screen holds the link's line until it lands, so the link
 * never changes under her.
 */
import { apiFetch } from '#lib/api.js';
import { hasAnyClient, loadClientCount, loadDoulaCounts, type DoulaCounts } from '#lib/client.js';
import { hasDoulaChoice, isAmbientContractor, isDoula, isOwner, isOwnerOrAdmin, opensOnMine, type LabeledValue } from '#lib/roles.js';
import { loadClientDrafts, type ClientDraft } from '#lib/clientDrafts.js';
import { loadDoulaRoster } from '#lib/staff.js';
import { CLIENTS_READ } from '#lib/clientsRead.js';
import type { PageLoad } from './$types';

export interface ClientsListGate {
	isContractor: boolean;
	isOwner: boolean;
	// Whether she holds the Doula role, which decides whether "Mine" is drawn (#2624).
	isDoula: boolean;
	// Whether anyone else holds the Doula role, without which the switch changes nothing (#2675).
	hasOtherDoulas: boolean;
	// Whether the Practice holds two or more Doulas, without which a Doula filter or column names one person (#3123).
	hasDoulaChoice: boolean;
	// Whether she is attached to at least one live Client, without which "Mine" can never match.
	hasMine: Promise<boolean>;
	// Whether the Practice holds any Client record at all; for a contractor Doula, any she is attached to.
	hasAnyClient: Promise<boolean>;
	// The Practice's Doulas, for the "Doula" filter: the roster is an Owner's
	// and an Admin's to read (ADR-0008), so it is empty for everyone else and
	// the filter is not drawn.
	doulas: Promise<LabeledValue[]>;
	// Every Doula on the roster, the ones who hold no Client included, so a shared link names her.
	everyDoula: Promise<LabeledValue[]>;
	// The reader's own Add a Client forms not saved yet (#1715); none for a contractor Doula, who adds nobody.
	drafts?: Promise<ClientDraft[]>;
	// Whether the list opens on "Mine" for her, which decides what an empty result offers.
	opensOnMine: boolean;
}

/*
 * The one read behind both the Doula filter's options and "Mine":
 * how many Clients each Doula holds. A failed read answers undefined, which each
 * derivation reads as "no guess": every Doula listed, and the switch drawn.
 */
async function loadCounts(practiceId: string, fetcher: typeof globalThis.fetch): Promise<DoulaCounts | undefined> {
	try {
		return await loadDoulaCounts((path, init) => apiFetch(path, init, fetcher), practiceId);
	} catch {
		return undefined;
	}
}

// "Mine" is drawn while her own count is above zero, and when the read failed.
async function hasMineFrom(counts: Promise<DoulaCounts | undefined>): Promise<boolean> {
	const read = await counts;
	return read ? read.mine > 0 : true;
}

/*
 * A failed read leaves the filter out rather than the list: the list does
 * not depend on it. `apiFetch`, not `apiFetchWithSession`, for the reason
 * `hasAnyClientRecord` gives. A Doula is left out only when the counts were
 * read and hold nothing for her.
 */
const loadRoster = (practiceId: string, fetcher: typeof globalThis.fetch) =>
	loadDoulaRoster((path, init) => apiFetch(path, init, fetcher), practiceId);

async function holdingClients(roster: Promise<LabeledValue[]>, counts: Promise<DoulaCounts | undefined>): Promise<LabeledValue[]> {
	const options = await roster;
	const read = await counts;
	const held = read?.doulas;
	if (!held) return options;
	return options.filter((option) => (held[option.value] ?? 0) > 0);
}

/*
 * A failed read answers "yes": the search works at a Practice of any
 * size, so the link it leads to is never wrong, only one screen longer.
 * `apiFetch`, not `apiFetchWithSession`, for the reason the Invoices
 * load gives: that helper's 401 handling calls `goto()` mid-`load`.
 */
async function hasAnyClientRecord(practiceId: string, fetcher: typeof globalThis.fetch): Promise<boolean> {
	try {
		return await hasAnyClient((path, init) => apiFetch(path, init, fetcher), practiceId);
	} catch {
		return true;
	}
}

// A failed read leaves them out, as the filter's does: the list does not wait on it.
async function loadDrafts(practiceId: string, fetcher: typeof globalThis.fetch): Promise<ClientDraft[]> {
	try {
		return await loadClientDrafts((path, init) => apiFetch(path, init, fetcher), practiceId);
	} catch {
		return [];
	}
}

async function hasAttachedClient(practiceId: string, fetcher: typeof globalThis.fetch): Promise<boolean> {
	try {
		const { records } = await loadClientCount((path, init) => apiFetch(path, init, fetcher), practiceId);
		return records > 0;
	} catch {
		return true;
	}
}

export const load: PageLoad = async ({ params, parent, fetch, depends }): Promise<ClientsListGate> => {
	depends(CLIENTS_READ);
	const { session } = await parent();
	const isContractor = isAmbientContractor(session);
	const wantsMine = !isContractor && isDoula(session) && session.hasOtherDoulas !== false;
	const wantsMarks = isOwnerOrAdmin(session);
	const counts = wantsMine || wantsMarks ? loadCounts(params.practiceId, fetch) : Promise.resolve(undefined);
	const roster = wantsMarks ? loadRoster(params.practiceId, fetch) : Promise.resolve([]);
	return {
		opensOnMine: opensOnMine(session),
		isContractor,
		isOwner: isOwner(session),
		isDoula: isDoula(session),
		hasOtherDoulas: session.hasOtherDoulas !== false,
		hasDoulaChoice: hasDoulaChoice(session),
		hasMine: wantsMine ? hasMineFrom(counts) : Promise.resolve(false),
		hasAnyClient: isContractor ? hasAttachedClient(params.practiceId, fetch) : hasAnyClientRecord(params.practiceId, fetch),
		drafts: isContractor ? Promise.resolve([]) : loadDrafts(params.practiceId, fetch),
		doulas: holdingClients(roster, counts),
		everyDoula: roster
	};
};
