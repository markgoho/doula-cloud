import { apiFetch } from '#lib/api.js';
import {
	CONTRACT_GROUPS,
	CONTRACTS_READ,
	contractsSearch,
	voidRequestsSearch,
	type ContractGroupsData,
	type ContractGroupPages,
	type VoidRequestsData
} from '#lib/contract.js';
import { doulaNarrowingOf } from '#lib/doulaNarrowing.js';
import { readGroups } from '#lib/groupedRead.js';
import { isOwnerOrAdmin, type LabeledValue } from '#lib/roles.js';
import { mapRead, streamRead, type StreamedRead } from '#lib/streamedRead.svelte.js';
import { loadDoulaRoster } from '#lib/staff.js';
import type { PageLoad } from './$types';

export interface ContractsPageData {
	read: Promise<StreamedRead<ContractGroupsData>>;
	voidRequests?: Promise<StreamedRead<VoidRequestsData>>;
	doulas: Promise<LabeledValue[]>;
}

// `GET .../contracts` is `anyStaff`; the void-requests read and the roster are Owner and Admin only.
// The address names only Mine and one Doula, so a chosen Contract (`?contract=`) never runs this again.
export const load: PageLoad = async ({ params, url, fetch, depends, parent }): Promise<ContractsPageData> => {
	depends(CONTRACTS_READ);
	const { session } = await parent();
	const narrowing = doulaNarrowingOf(url.searchParams, session);
	const isQueueRead = isOwnerOrAdmin(session);
	const reads = CONTRACT_GROUPS.map((view) =>
		streamRead(
			'GET /api/practices/{practiceId}/contracts',
			{ practiceId: params.practiceId },
			{ fetcher: fetch, query: contractsSearch({ view, order: '', ...narrowing }) }
		)
	);
	return {
		read: readGroups(CONTRACT_GROUPS, reads, (groups: ContractGroupPages) => ({ groups, ...narrowing })),
		voidRequests: isQueueRead
			? mapRead(
					streamRead(
						'GET /api/practices/{practiceId}/contracts/void-requests',
						{ practiceId: params.practiceId },
						{ fetcher: fetch, query: voidRequestsSearch(narrowing) }
					),
					(queue) => ({ ...queue, ...narrowing })
				)
			: undefined,
		doulas: isQueueRead ? loadDoulaRoster((path, init) => apiFetch(path, init, fetch), params.practiceId) : Promise.resolve([])
	};
};
