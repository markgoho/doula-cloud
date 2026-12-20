import type { ClientSearchFields, ClientSearchResult } from '#lib/client.js';
import { refusalError } from '#lib/formErrors.js';
import type { Fetcher } from '#lib/fetcher.js';
import { readJson } from '#lib/readJson.js';

export interface SearchPage extends ClientSearchResult {
	nextCursor?: string;
}

/**
 * One page of Find a Client's results. A POST with the boxes in its body,
 * and the previous page's `nextCursor` beside them for every page after the
 * first: nothing typed is ever in an address (#1829).
 */
export async function searchPage(
	fetcher: Fetcher,
	practiceId: string,
	fields: ClientSearchFields,
	cursor?: string
): Promise<SearchPage> {
	const response = await fetcher(`/api/practices/${practiceId}/clients/search`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(cursor ? { ...fields, cursor } : fields)
	});
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readJson(response);
}
