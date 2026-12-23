/**
 * The care a Staff member is on now, and the care the Practice could add her
 * to (#3764). Both are the Clients list's own read, so this page shows
 * nothing that list does not already show the same reader. "On" is a granted
 * Attachment on care that has not ended, which is what the read's `doula`
 * filter and each line's `doulaIds` say.
 */
import { careChoices, type CareChoice } from '#lib/careChoice.js';
import { loadClients, type ClientListItem, type OpenEngagement } from '#lib/client.js';
import type { Fetcher } from '#lib/fetcher.js';
import { isSearchShown, SEARCH_PAST_ITEMS } from '#lib/listSearch.js';
import { PaginatedList, type CursorPage, type DeferredPaginatedList } from '#lib/paginatedList.svelte.js';
import { isAmbientContractor, isDoula } from '#lib/roles.js';
import type { StaffSummary } from '#lib/staff.js';

export const CLIENTS_FAILED = 'The Clients did not load.';

export interface MemberCareReader {
	fetcher: Fetcher;
	practiceId: string;
	staffId: string;
	timeZone: string;
	now: Date;
}

/**
 * How many pieces of care the picker draws once it has a search, which
 * reaches the rest. Short of that it draws them all.
 */
export const CHOICES_SHOWN = 5;

/**
 * Whether an Owner or an Admin can add this Staff member to a Client. A
 * contractor who holds neither role takes work by accepting an Offer
 * (ADR-0008). Drawing only: the BFF decides on the write.
 */
export function canBeAdded(member: Pick<StaffSummary, 'roles' | 'employmentType'>): boolean {
	return isDoula(member) && !isAmbientContractor({ roles: member.roles, isContractor: member.employmentType === 'contractor' });
}

function careWhere(clients: readonly ClientListItem[], isKept: (care: OpenEngagement) => boolean, { timeZone, now }: MemberCareReader): CareChoice[] {
	const kept = clients.map((client) => ({ ...client, openEngagements: (client.openEngagements ?? []).filter((care) => isKept(care)) }));
	return careChoices(kept, timeZone, now);
}

function isOn(care: OpenEngagement, staffId: string): boolean {
	return (care.doulaIds ?? []).includes(staffId);
}

/**
 * One page of the care the Staff member is on.
 */
export async function loadMemberCare(reader: MemberCareReader, cursor: string): Promise<CursorPage<CareChoice>> {
	const page = await loadClients(reader.fetcher, reader.practiceId, { doula: reader.staffId, cursor });
	return { ...page, items: careWhere(page.items, (care) => isOn(care, reader.staffId), reader) };
}

/**
 * The care the Staff member is on, held by the page so it is read beside the
 * roster rather than after it, and read again after an add.
 */
export class MemberCareList {
	readonly #reader: () => MemberCareReader;
	list: DeferredPaginatedList<CareChoice>;

	constructor(reader: () => MemberCareReader) {
		this.#reader = reader;
		this.list = $state.raw(this.#fresh());
	}

	#fresh(): DeferredPaginatedList<CareChoice> {
		return PaginatedList.deferred<CareChoice>({
			loadPage: (cursor) => loadMemberCare(this.#reader(), cursor),
			failureMessage: CLIENTS_FAILED
		});
	}

	/**
	 * The rows on screen stay until the new ones have landed.
	 */
	async readAgain(): Promise<void> {
		const fresh = this.#fresh();
		await fresh.ask();
		this.list = fresh;
	}
}

/**
 * The first care the Staff member is not on, by the Client's name where one
 * is typed. Reads on past a page she holds whole, so a full first page never
 * reads as nobody to add her to.
 */
export async function loadCareToAdd(reader: MemberCareReader, name: string): Promise<{ choices: CareChoice[]; hasMore: boolean }> {
	const found: CareChoice[] = [];
	let cursor: string | undefined;
	do {
		const page = await loadClients(reader.fetcher, reader.practiceId, { name, live: true, cursor });
		found.push(...careWhere(page.items, (care) => !isOn(care, reader.staffId), reader));
		cursor = page.hasMore ? page.nextCursor : undefined;
	} while (cursor && found.length <= SEARCH_PAST_ITEMS);
	const hasMore = isSearchShown({ count: found.length });
	return { choices: hasMore ? found.slice(0, CHOICES_SHOWN) : found, hasMore };
}
