/**
 * A Client's details journey, as module state (#1610): the record on
 * file it starts from, the draft each question page writes, and the
 * screen that opened it.
 *
 * Separate from intake's `intakeDraft` and for the reason
 * `questions/questionJourney.ts` gives: each journey's route fixtures
 * seed their own state, and two journeys sharing one draft would measure
 * whichever fixture was imported last. The Practice's template is the
 * one thing shared, through `intakeFlow`, because it is the Practice's
 * and the same for both.
 */

import type { Fetcher } from './fetcher.js';
import { ClientReadError, loadClientDetail, recordOf, survivorOf, type ClientDetail, type ClientDetailRead } from './clientDetail.js';
import { answersOnFile, canAddDetails } from './clientDetailsJourney.js';
import { formatPhoneNumber } from './contactDetails.js';
import { IntakeDraft } from './intakeDraft.svelte.js';
import { PageRead } from './pageRead.svelte.js';
import { pageReadWords } from './readWords.js';

export class ClientDetailsFlow {
	/**
	The Client whose read is in flight, so a re-run while it is is a no-op.
	*/
	#readingFor = '';
	clientId = $state('');
	/**
	 * Her record's read: loading, loaded with the record on file as it was
	 * read when the journey opened, or failed. One value, where a status
	 * and an error string beside it were two (#2258's shape).
	 */
	readonly read = new PageRead<ClientDetailRead>();
	/**
	Whether the read was refused because no such Client exists here.
	*/
	isMissing = $state(false);
	/**
	 * The Engagement whose page opened the journey, which is where the
	 * first question's Back and the save go. Undefined when her record
	 * opened it, which is then where they go.
	 */
	engagementId = $state<string | undefined>();
	/**
	What has been typed, mirrored per Client under its own namespace.
	*/
	readonly draft = new IntakeDraft('details');

	/**
	 * The door (#1610): forgets any earlier visit, so the journey starts
	 * from the record on file rather than from a draft an earlier visit
	 * left behind -- the same reason intake's door clears its draft.
	 */
	open(clientId: string, engagementId: string | undefined): void {
		this.clientId = clientId;
		this.#readingFor = '';
		this.isMissing = false;
		this.read.reset();
		this.engagementId = engagementId;
		this.draft.scope = clientId;
		this.draft.clear();
	}

	/**
	 * Reads her record and opens the draft from it. A second call for the
	 * same Client is a no-op once it is under way, so a layout effect that
	 * re-runs on each step costs one comparison rather than a round trip.
	 *
	 * A read for one Client that answers after the journey has moved on to
	 * another -- `open` or `load` for someone else -- is dropped, record
	 * and draft alike: the latest read wins (`PageRead`).
	 */
	async load(fetcher: Fetcher, practiceId: string, clientId: string): Promise<void> {
		if (this.clientId === clientId && (this.read.isLoaded || this.#readingFor === clientId)) return;
		this.clientId = clientId;
		this.#readingFor = clientId;
		this.isMissing = false;
		await this.read.load(async () => {
			const record = await loadClientDetail(fetcher, practiceId, clientId);
			// The draft is seeded before the read lands, so a question mounted
			// on the read's arrival already holds the value on file. A merged
			// row carries only `{id, standing, mergedInto}`, and an erased
			// one only placeholders: neither is a record to start from.
			if (this.#readingFor === clientId && canAddDetails(record)) {
				this.draft.start(clientId, { ...answersOnFile(record), phone: formatPhoneNumber(record.phone) });
			}
			return record;
		}, (error) => {
			this.isMissing = error instanceof ClientReadError && (error.status === 404 || error.status === 400);
			return pageReadWords(error);
		});
		if (this.#readingFor === clientId && this.read.state.status !== 'loading') this.#readingFor = '';
	}

	/**
	The record on file, once read.
	*/
	get record(): ClientDetail | undefined {
		return recordOf(this.read.value);
	}

	/**
	The record this one was merged into, when it was.
	*/
	get survivor(): string | undefined {
		return survivorOf(this.read.value);
	}

}

/**
The one details journey the `details` layout and its steps share.
*/
export const clientDetails = new ClientDetailsFlow();
