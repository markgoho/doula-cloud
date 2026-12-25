/**
 * What has been answered so far in the act that records a time a Doula
 * cannot be reached (#2934), across its per-step routes.
 *
 * Held as `intakeDraft` holds an intake: module state the journey's pages
 * share, mirrored per tab and per Practice in `typedForms.ts`, and cleared on
 * save. The reason is free text about a person's evening and is held here
 * only, never in an address.
 */

import { forgetTyped, keepTyped, typed } from './typedForms.js';

interface Answers {
	staffId: string;
	staffName: string;
	startsAt: string;
	endsAt: string;
	reason: string;
	cover: Record<string, string>;
	skipsCover?: boolean;
}

function blank(): Answers {
	return { staffId: '', staffName: '', startsAt: '', endsAt: '', reason: '', cover: {} };
}

export class CannotBeReachedDraft {
	scope = $state('');
	answers = $state<Answers>(blank());

	get #key(): string {
		return `cannot-be-reached:${this.scope}`;
	}

	start(scope: string): void {
		if (this.scope === scope) return;
		this.scope = scope;
		this.answers = { ...blank(), ...typed<Partial<Answers>>(this.#key) };
	}

	update(changes: Partial<Answers>): void {
		this.answers = { ...this.answers, ...changes };
		keepTyped(this.#key, this.answers);
	}

	setCover(engagementId: string, value: string): void {
		this.update({ cover: { ...this.answers.cover, [engagementId]: value } });
	}

	/**
	Keeps only the answers for births still asked about.
	*/
	keepCover(engagementIds: readonly string[]): void {
		const kept = Object.fromEntries(Object.entries(this.answers.cover).filter(([id]) => engagementIds.includes(id)));
		this.update({ cover: kept });
	}

	clear(): void {
		forgetTyped(this.#key);
		this.answers = blank();
	}

	/**
	The person signed out: nothing of the draft stays in memory.
	*/
	forget(): void {
		this.clear();
		this.scope = '';
	}
}

export const cannotBeReachedDraft = new CannotBeReachedDraft();
