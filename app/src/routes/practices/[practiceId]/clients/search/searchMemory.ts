import type { ClientSearchFields, ClientSearchResult } from '#lib/client.js';

export interface RememberedSearch {
	practiceId: string;
	fields: ClientSearchFields;
	result: ClientSearchResult;
}

const held: { search?: RememberedSearch } = {};

export function rememberSearch(search: RememberedSearch): void {
	held.search = search;
}

export function recallSearch(practiceId: string): RememberedSearch | undefined {
	return held.search?.practiceId === practiceId ? held.search : undefined;
}

export function forgetSearch(): void {
	held.search = undefined;
}
