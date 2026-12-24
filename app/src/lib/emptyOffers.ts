import { careChoices, type CareChoice } from '#lib/careChoice.js';
import { loadClients } from '#lib/client.js';
import { loadPracticeContracts, type ContractListItem } from '#lib/contract.js';
import type { Fetcher } from '#lib/fetcher.js';

export const OFFERS_SHOWN = 10;

export interface Offers<T> {
	rows: T[];
	hasMore: boolean;
}

function firstOffers<T>(found: readonly T[], hasNextPage: boolean): Offers<T> {
	return { rows: found.slice(0, OFFERS_SHOWN), hasMore: hasNextPage || found.length > OFFERS_SHOWN };
}

async function orNone<T>(read: () => Promise<Offers<T>>): Promise<Offers<T> | undefined> {
	try {
		return await read();
	} catch {
		return undefined;
	}
}

export interface CareReader {
	fetcher: Fetcher;
	practiceId: string;
	timeZone: string;
	now: Date;
	/**
	 * A contractor's own Staff id: only the care that contractor is on takes their Contract.
	 */
	contractorId?: string;
}

/**
 * The care under way, intake included. Asked only of a Practice whose
 * Contracts list is empty, so none of it has a Contract.
 */
export function loadCareForContract({ fetcher, practiceId, timeZone, now, contractorId }: CareReader): Promise<Offers<CareChoice> | undefined> {
	return orNone(async () => {
		const page = await loadClients(fetcher, practiceId);
		const clients = contractorId
			? page.items.map((client) => ({ ...client, openEngagements: (client.openEngagements ?? []).filter((care) => care.doulaIds?.includes(contractorId)) }))
			: page.items;
		return firstOffers(careChoices(clients, timeZone, now), page.hasMore);
	});
}

export function loadSignedContracts(fetcher: Fetcher, practiceId: string): Promise<Offers<ContractListItem> | undefined> {
	return orNone(async () => {
		const page = await loadPracticeContracts(fetcher, practiceId, { view: 'signed', order: '', isMine: false, doula: '' });
		return firstOffers(page.items, page.hasMore);
	});
}
