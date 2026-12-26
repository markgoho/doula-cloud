import { readFeedback, type FeedbackList, type FeedbackSummary } from './feedback.ts';
import { PagedList } from './pagedList.svelte.ts';

/**
 * All Feedback, and the pieces with no GitHub issue yet. Both outlive the
 * list's own page, so an opened piece leads back to the rows as they were left.
 */
export class FeedbackLists {
	readonly all: PagedList<FeedbackSummary>;
	readonly unopened: PagedList<FeedbackSummary>;
	/**
	The list last on screen.
	*/
	shown: FeedbackList = 'all';

	constructor(onsignedout: () => unknown, fetcher: typeof fetch) {
		this.all = new PagedList((cursor) => readFeedback('all', cursor, fetcher), onsignedout);
		this.unopened = new PagedList((cursor) => readFeedback('unopened', cursor, fetcher), onsignedout);
	}
}
