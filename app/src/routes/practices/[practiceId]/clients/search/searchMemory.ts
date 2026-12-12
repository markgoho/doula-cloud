import type { ClientSearchFields } from '#lib/client.js';
import type { SearchPage } from './searchPage.js';

export interface RememberedSearch {
	practiceId: string;
	fields: ClientSearchFields;
	result: SearchPage;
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
