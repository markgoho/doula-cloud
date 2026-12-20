/**
 * What gate two (ADR-0017's amendment, #814) needs to carry from the
 * page a details save was made on to the journey's `duplicate` page and
 * back (#2048) -- the same
 * "module state a whole sequence shares" idiom `intakeDraft.svelte.ts`
 * uses, scoped to one edit act rather than to a multi-step sequence.
 *
 * Mirrored to plain sessionStorage per tab and per Client, the way intake's
 * draft is today, so a reader who reloads the duplicate page reads the same
 * question again rather than being sent away (#3229). Cleared with the
 * draft. ADR-0059's guard (encrypted, deleted at sign-out) reaches this
 * mirror with the others when #1934 lands.
 */

import { blankClientFields, type ClientEditFields, type CollisionMatch } from './client.js';

interface Stored {
	fields: ClientEditFields;
	matches: CollisionMatch[];
	backHref?: string;
}

const storageKey = (clientId: string) => `doula-cloud:edit-merge:${clientId}`;

function readMirror(clientId: string): Partial<Stored> | undefined {
	try {
		const raw = sessionStorage.getItem(storageKey(clientId));
		return raw === null ? undefined : (JSON.parse(raw) as Partial<Stored>);
	} catch {
		return undefined;
	}
}

function writeMirror(clientId: string, stored: Stored | undefined): void {
	try {
		if (stored) sessionStorage.setItem(storageKey(clientId), JSON.stringify(stored));
		else sessionStorage.removeItem(storageKey(clientId));
	} catch {
		// The draft still lives in module state.
	}
}

export class EditMergeDraft {
	/**
	 * The Client whose edit was refused by gate two.
	 */
	clientId = $state('');
	/** What was typed for `clientId` and not yet saved -- what "This is
	 * her" or the override would write, had gate two not fired. */
	fields = $state<ClientEditFields>(blankClientFields());
	/**
	 * The possible duplicates gate two named.
	 */
	matches = $state<CollisionMatch[]>([]);
	/**
	 * Where the duplicate page's Back goes: the screen the refused save was
	 * made from -- her details journey's check page, or the question a
	 * Change on her record opened (#2048). Undefined goes to her record.
	 */
	backHref = $state<string | undefined>();
	/**
	 * Opens the draft with one edit's refused attempt.
	 *
	 * There was a `mergeOffered` flag here until #813 (ADR-0040), saying
	 * whether "This is her" was available at all. It always is now: two
	 * records that both carry history merge, and attachment only decides
	 * which of them survives -- which each match's own `wouldSurvive`
	 * already says.
	 */
	open(
		clientId: string,
		fields: ClientEditFields,
		matches: CollisionMatch[],
		backHref?: string
	): void {
		this.clientId = clientId;
		this.fields = fields;
		this.matches = matches;
		this.backHref = backHref;
		writeMirror(clientId, { fields, matches, backHref });
	}

	/** The draft a reload left in this tab for `clientId`, if the module
	 * holds none. */
	restore(clientId: string): void {
		if (this.matches.length > 0) return;
		const stored = readMirror(clientId);
		const matches = stored?.matches ?? [];
		if (stored === undefined || matches.length === 0) return;
		this.clientId = clientId;
		this.fields = { ...blankClientFields(), ...stored.fields };
		this.matches = matches;
		this.backHref = stored.backHref;
	}

	/** Everything the draft holds, gone -- what a save that went through,
	 * in either direction, leaves behind. */
	clear(): void {
		if (this.clientId) writeMirror(this.clientId, undefined);
		this.clientId = '';
		this.fields = blankClientFields();
		this.matches = [];
		this.backHref = undefined;
	}

	/** The draft for `clientId` dropped from the tab as well as from memory,
	 * for a reader who leaves the question unanswered. */
	discard(clientId: string): void {
		this.forgetStored(clientId);
		if (this.clientId === clientId) this.clear();
	}

	/** Only the tab's copy, for a record opened again: a reload has left
	 * nothing in memory for `clear` to find. */
	forgetStored(clientId: string): void {
		writeMirror(clientId, undefined);
	}
}

/**
The one draft the edit page and its `duplicate` sub-route share.
*/
export const editMergeDraft = new EditMergeDraft();
