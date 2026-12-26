import { readDormantPractices, type DormantPractice } from './dormantPractices.ts';
import { PagedList } from './pagedList.svelte.ts';
import { readPractices, type PracticeListKind, type PracticeRow } from './practices.ts';

/**
 * The three Practices lists. They outlive the list's own page, so an opened
 * Practice leads back to the rows as they were left.
 */
export class PracticeLists {
	readonly live: PagedList<PracticeRow>;
	readonly dormant: PagedList<DormantPractice>;
	readonly deleted: PagedList<PracticeRow>;
	/**
	The list last on screen.
	*/
	shown: PracticeListKind = 'live';

	constructor(onsignedout: () => unknown, fetcher: typeof fetch) {
		this.live = new PagedList((cursor) => readPractices('live', cursor, fetcher), onsignedout);
		this.dormant = new PagedList((cursor) => readDormantPractices(cursor, fetcher), onsignedout);
		this.deleted = new PagedList((cursor) => readPractices('deleted', cursor, fetcher), onsignedout);
	}
}
