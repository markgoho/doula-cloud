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
 * It also decides what the list is drawn with: how many Client records the
 * Practice holds says whether the filter boxes and the switch are there
 * (ADR-0089). Handed over unawaited (#2249), so a click changes screen at once.
 */
import { apiFetch } from '#lib/api.js';
import { loadClientCount, loadDoulaCounts, type ClientRecords, type DoulaCounts } from '#lib/client.js';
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
	// How many Client records the Practice holds; for a contractor Doula, how many that Doula is attached to.
	records: Promise<ClientRecords>;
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
 * `countRecords` gives. A Doula is left out only when the counts were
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
 * A failed read answers "unknown", which draws every control and never says
 * the Practice has no Clients. `apiFetch`, not `apiFetchWithSession`, for the
 * reason the Invoices load gives: that helper's 401 handling calls `goto()`
 * mid-`load`.
 */
async function countRecords(practiceId: string, fetcher: typeof globalThis.fetch): Promise<ClientRecords> {
	try {
		const { records } = await loadClientCount((path, init) => apiFetch(path, init, fetcher), practiceId);
		return records;
	} catch {
		return 'unknown';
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
		records: countRecords(params.practiceId, fetch),
		drafts: isContractor ? Promise.resolve([]) : loadDrafts(params.practiceId, fetch),
		doulas: holdingClients(roster, counts),
		everyDoula: roster
	};
};
