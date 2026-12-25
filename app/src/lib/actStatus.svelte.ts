/**
 * What an act on a record says it did (#3755): "Contract saved.", "Visit
 * saved". A record holds one such status at a time. It goes when the person
 * leaves the tab it was said on, at the next act that is written, and when
 * another act speaks or `clear` is called. A record provides the rule once
 * with `provideActStatus`; anything drawn inside it says its status through
 * `actStatus()` and gets the rule with it. Outside such a record the status
 * lasts until its owner clears it.
 *
 * `outcome.ts` is the other half: it carries a message across a navigation,
 * and the record that receives it says it here.
 */
import { getContext, setContext, untrack } from 'svelte';
import { heldReadState } from './heldReads.svelte.js';

class StatusLine {
	#said = $state.raw<{ by: ActStatus; message: string; writes: number } | undefined>();
	readonly #writes: () => number;

	constructor(writes: () => number) {
		this.#writes = writes;
	}

	read(by: ActStatus): string {
		const said = this.#said;
		return said?.by === by && said.writes === this.#writes() ? said.message : '';
	}

	say(by: ActStatus, message: string): void {
		this.#said = { by, message, writes: untrack(this.#writes) };
	}

	clear(): void {
		this.#said = undefined;
	}
}

export class ActStatus {
	readonly #line: StatusLine;

	constructor(line: StatusLine) {
		this.#line = line;
	}

	/**
	What this act said, or the empty string once it has gone.
	*/
	get message(): string {
		return this.#line.read(this);
	}

	/**
	Called once the act is written, in place of whatever the record said before.
	*/
	say(message: string): void {
		this.#line.say(this, message);
	}

	/**
	Called as an act starts, so a refusal never sits beside the last act's status.
	*/
	clear(): void {
		this.#line.clear();
	}
}

const LINE = Symbol('act-status');

/**
 * Makes this component the record. `picked` is the tab the address names;
 * `isHome` says whether a tab stands on the record's own page, where moving
 * between tabs leaves nothing.
 */
export function provideActStatus(picked: () => string | undefined, isHome: (tab: string) => boolean): void {
	const line = new StatusLine(() => heldReadState.writes);
	setContext(LINE, line);

	let last: { tab: string | undefined } | undefined;
	const isOnPage = (tab: string | undefined) => tab === undefined || isHome(tab);
	const current = $derived(picked());
	$effect(() => {
		const tab = current;
		untrack(() => {
			const from = last;
			last = { tab };
			if (from !== undefined && !(isOnPage(from.tab) && isOnPage(tab))) line.clear();
		});
	});
}

/**
 * One act's status. Called while a component starts.
 */
export function actStatus(): ActStatus {
	return new ActStatus(getContext<StatusLine | undefined>(LINE) ?? new StatusLine(() => 0));
}
