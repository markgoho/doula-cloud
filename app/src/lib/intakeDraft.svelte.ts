/**
 * What has been typed into intake so far, across its per-step routes
 * (#466).
 *
 * ## Why a module and not a load function
 *
 * Intake is one question per page, each page a real route with a real
 * `href` -- that is what `StepRail` and the Change links on
 * check-answers both need. The answers, though, belong to the sequence
 * rather than to any one page, and there is no server record to hang
 * them off until the save. So they live here, in module state the
 * `clients/new` layout owns, and every step reads and writes the same
 * draft.
 *
 * ## Why a mirror as well
 *
 * Module state survives a client-side navigation and nothing else. A
 * doula typing on a phone who pulls to refresh, or follows a link and
 * comes back, would otherwise lose a half-typed record. The mirror
 * (`typedForms.ts`: encrypted, deleted at sign-out) is per-tab and
 * per-Practice, and is cleared on a successful save. A tab that closed, or
 * another device, goes on from the service's own copy (`clientDrafts.ts`,
 * #1715).
 */

import type { ClientDraft } from './bff.generated.js';
import { blankClientFields } from './client.js';
import type { ClientCreateFields, ClientMatch, ClientSearchFields } from './client.js';
import { forgetTyped, keepTyped, typed } from './typedForms.js';
import { carriedGivenName, searchedName, type IntakeOrigin } from './intakeJourney.js';

/** One answer to a Practice-defined question. The three shapes cover
 * the five field types intake collects: text and single-select are a
 * string, multi-select is a list, and a checkbox is a boolean. */
export type FieldValue = string | string[] | boolean;

/** Every structural column but `id`, plus the Practice-defined layer --
 * the full `client.Record` shape the create call sends (#466). */
export interface IntakeAnswers extends ClientCreateFields {
	addressLine1: string;
	addressLine2: string;
	addressLocality: string;
	addressRegion: string;
	addressPostalCode: string;
	fieldValues: Record<string, FieldValue>;
}

export function blankAnswers(): IntakeAnswers {
	return blankClientFields() as IntakeAnswers;
}

function readAnswers(key: string): IntakeAnswers | undefined {
	const kept = typed<Partial<IntakeAnswers>>(key);
	return kept && { ...blankAnswers(), ...kept };
}

export class IntakeDraft {
	/**
	 * Which journey the draft belongs to, so two journeys' drafts never
	 * share a stored copy: `intake` for a new Client, `details` for the
	 * details added from her record (#1610).
	 */
	readonly #namespace: string;
	/**
	 * What the service calls this form while it is not saved as a Client
	 * (#1715, `clientDrafts.ts`), from the first key typed, and whether it
	 * holds all of it. Mirrored, so a reload goes on with the same draft.
	 */
	#kept = $state<{ id: string; isSaved: boolean } | undefined>();
	/** What the draft is for: the Practice in intake, the Client in her
	 * details journey. Half of the stored copy's key. */
	scope = $state('');
	answers = $state<IntakeAnswers>(blankAnswers());
	/**
	 * Which steps the reader has been through, in the order they were
	 * walked. An array rather than a Set so it serializes and so Svelte's
	 * proxy reports a push; `journeySteps` asks it with `includes`, which
	 * is why no Set is needed at all.
	 */
	visitedSteps = $state<string[]>([]);
	/**
	 * The matches a refused save named (#466's duplicate-check page).
	 * Held here rather than in the page's own state because the page that
	 * shows them is a route of its own, reached by navigation.
	 */
	matches = $state<ClientMatch[]>([]);
	/**
	 * The screen that opened the add form (#1609), which is where its
	 * Back goes. Undefined when it is not known, which is then the Clients
	 * list. Module state only, not mirrored: the form's own URL carries it,
	 * so a reload of that page reads it again. It names a screen, never a Client, so it
	 * may sit in the URL.
	 */
	origin = $state<IntakeOrigin | undefined>();
	/**
	 * The four values a Consultation Request handed over, as given, when
	 * it opened intake. Outside `answers` on purpose: `answers` is what the
	 * save sends and what the form edits, and this is neither. The form
	 * shows a name of two or more words from it (`searchedName`).
	 * Mirrored under a key of its own (#1829): the request hands it over
	 * in module memory, not the URL, so the mirror is the only place a
	 * reload can read it back from.
	 */
	searched = $state<ClientSearchFields | undefined>();

	/**
	 * The Consultation Request this save adds as a Client (#3177), when
	 * the Staff member came from one. The save sends its id, so the BFF
	 * takes the email and phone from the request itself and marks it
	 * added in the same transaction. Mirrored under a key of its own, so a
	 * reload keeps it.
	 */
	requestId = $state<string | undefined>();

	constructor(namespace = 'intake') {
		this.#namespace = namespace;
	}

	get #requestKey(): string {
		return `${this.#storageKey}:request`;
	}

	get #storageKey(): string {
		return `${this.#namespace}:${this.scope}`;
	}

	get #keptKey(): string {
		return `${this.#storageKey}:draft`;
	}

	#keep(kept: { id: string; isSaved: boolean }): void {
		this.#kept = kept;
		keepTyped(this.#keptKey, kept);
	}

	get #searchedKey(): string {
		return `${this.#storageKey}:searched`;
	}

	get id(): string | undefined {
		return this.#kept?.id;
	}

	get isSaved(): boolean {
		return this.#kept?.isSaved ?? false;
	}

	carryRequest(requestId: string | undefined): void {
		if (!requestId) return;
		this.requestId = requestId;
		keepTyped(this.#requestKey, requestId);
	}

	/**
	 * A name of two or more words a Consultation Request handed over,
	 * which carries into neither name field (#1716) and which the form
	 * shows (#1758). It is never saved.
	 */
	get searchedName(): string | undefined {
		return searchedName(this.searched?.name);
	}

	/** Whether the one fact ADR-0017 requires is here. Read by `start`,
	 * to decide whether carried values are seeding an empty
	 * draft or would overwrite a typed one, and by `givenNameRefusal`,
	 * which is what every page's save asks before sending anything. */
	get hasGivenName(): boolean {
		return this.answers.givenName.trim() !== '';
	}

	/**
	 * Opens the draft for a Practice, or in the details journey for a
	 * Client.
	 *
	 * `carried` seeds a draft that has nothing in it yet, and never
	 * overwrites one that does: the details journey opens it with the
	 * answers already on her record (#1610). Intake seeds through `carry`
	 * instead, as its layout mounts.
	 */
	start(scope: string, carried: Partial<IntakeAnswers> = {}): void {
		if (this.scope !== scope) {
			this.scope = scope;
			this.answers = readAnswers(this.#storageKey) ?? blankAnswers();
			this.searched = typed<ClientSearchFields>(this.#searchedKey);
			this.requestId = typed<string>(this.#requestKey);
			this.#kept = typed(this.#keptKey);
			this.visitedSteps = [];
			this.matches = [];
		}
		if (!this.hasGivenName) {
			this.answers = { ...this.answers, ...carried };
		}
	}

	/**
	 * Seeds the draft with what a Consultation Request handed over (#3177),
	 * in module memory (#1829, `#lib/intakeHandoff.ts`). A one-word name fills Given name; a name of
	 * two or more words fills no field and is shown from `searched`
	 * (#1716, #1758). A key left blank is left off, since a
	 * blank would overwrite. Mirrored like any other answer, so a reload of
	 * the form keeps it.
	 */
	carry(fields: ClientSearchFields | undefined): void {
		if (!fields) return;
		const seeded: Partial<IntakeAnswers> = {};
		const givenName = carriedGivenName(fields.name);
		if (givenName) seeded.givenName = givenName;
		for (const key of ['dateOfBirth', 'email', 'phone'] as const) {
			const value = fields[key].trim();
			if (value) seeded[key] = value;
		}
		this.update(seeded);
		this.searched = { ...fields };
		keepTyped(this.#searchedKey, this.searched);
	}

	/** Records an answer and mirrors the draft, so the next page and the
	 * next page load both see it. */
	update(changes: Partial<IntakeAnswers>): void {
		this.answers = { ...this.answers, ...changes };
		keepTyped(this.#storageKey, this.answers);
	}

	/**
	Records what a person typed, as something the service has yet to keep.
	*/
	type(changes: Partial<IntakeAnswers>): void {
		this.update(changes);
		this.#keep({ id: this.id ?? crypto.randomUUID(), isSaved: false });
	}

	markSaved(): void {
		if (this.#kept) this.#keep({ ...this.#kept, isSaved: true });
	}

	/**
	 * Goes on with a draft the service kept. What this tab typed of it and
	 * has not saved is newer, so it stays.
	 */
	resume(draft: ClientDraft): void {
		if (this.id === draft.id && !this.isSaved) return;
		const { id, givenName, familyName, preferredName, email, phone, consultationRequestId, requestName } = draft;
		this.clear();
		this.update({ givenName, familyName, preferredName, email, phone });
		if (consultationRequestId) {
			this.carryRequest(consultationRequestId);
			this.searched = { name: requestName ?? '', dateOfBirth: '', email, phone };
			keepTyped(this.#searchedKey, this.searched);
		}
		this.#keep({ id, isSaved: true });
	}

	setFieldValue(fieldId: string, value: FieldValue): void {
		this.update({ fieldValues: { ...this.answers.fieldValues, [fieldId]: value } });
	}

	/** Marks a step answered. Idempotent: a reader who walks the same
	 * question twice has still answered it once. */
	visit(stepId: string): void {
		if (!this.visitedSteps.includes(stepId)) {
			this.visitedSteps = [...this.visitedSteps, stepId];
		}
	}

	/** Everything the draft holds, gone -- what a save that went through
	 * leaves behind, so the next Client starts blank. */
	clear(): void {
		forgetTyped(this.#storageKey);
		forgetTyped(this.#searchedKey);
		forgetTyped(this.#requestKey);
		forgetTyped(this.#keptKey);
		this.#kept = undefined;
		this.requestId = undefined;
		this.answers = blankAnswers();
		this.visitedSteps = [];
		this.matches = [];
		this.origin = undefined;
		this.searched = undefined;
	}

	/**
	The person signed out: nothing of the draft stays in memory.
	*/
	forget(): void {
		this.clear();
		this.scope = '';
	}
}

/**
The one draft the `clients/new` layout and its steps share.
*/
export const intakeDraft = new IntakeDraft();
