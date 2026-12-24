/**
 * One in-page section's load/mutate state: what it holds, the last
 * failure's message, and whether an operation is in flight.
 *
 * The Engagement hub (#841) is nine sections deep and, before this,
 * re-derived the same three facts nine times over: a value, an error
 * string, and a busy flag, each behind its own hand-written
 * `catch (error_) { x = error_ instanceof Error ? error_.message : '...' }`.
 * `PaginatedList` already proved this shape for the three list sections
 * (Visits, Messages, Activity) that page for more; this is the same idea
 * for a section that loads once and is occasionally mutated in place --
 * Care Plan, Birth Plan, the Contract, Invoices, Offers, and the header's
 * portal-invite action.
 *
 * `load` and `mutate` differ in one way: `mutate` will not start a second
 * run while one is already in flight (a double click on "Save" is one
 * request, not two), the same guard `PaginatedList.loadMore` makes. `load`
 * does not guard, because a route's mount-time fetch and a push-triggered
 * refetch (Messages) are each expected to be able to re-run on their own
 * schedule rather than being silently dropped by an earlier call that
 * hasn't settled yet.
 *
 * Both report whether they succeeded, so a caller can chain a second step
 * -- reloading a list after creating a row in it -- without nesting one
 * call inside the other's own try/finally.
 */

import { CONNECTION_PROBLEM } from './formErrors.js';
import {
	beginRefresh,
	dropHeld,
	heldRead,
	holdKey,
	isRefusedRead,
	sharedRead,
	whenAtRest,
	writesSoFar
} from './heldReads.svelte.js';
import { readAgainWithSignal } from './signalState.svelte.js';

/**
 * What a `load` draws before it reads, and what it does with each answer
 * (#3611, ADR-0078). `hold` names the read; its key adds the page's path,
 * so the name carries whatever else the read depends on. `search` names the
 * query parameters that count, none by default. `apply` takes each answer
 * as it is drawn, for what a section keeps outside `value`.
 */
export interface SectionHold<R, T = R> {
	hold?: string;
	search?: readonly string[];
	apply?: (read: R) => void | Promise<void>;
	/**
	 * What `value` becomes, when it is a part of what the read returns.
	 */
	select?: (read: R) => T;
	/**
	 * Whether an answer that lands behind the drawn section may replace it:
	 * not once the person has loaded more rows or opened a form.
	 */
	canRedraw?: () => boolean;
}

export class SectionState<T> {
	#generation = 0;
	#drawnKey: string | undefined;
	#hasRead = false;
	value = $state<T>() as T;
	/**
	The last failure's message, or the empty string. Cleared when a load
	or mutate starts.
	*/
	error = $state('');
	/**
	Whether a `load` or `mutate` is in flight.
	*/
	isBusy = $state(false);
	/**
	Whether a `load` or `mutate` has finished at least once, either way:
	until then a section has nothing to say, empty or not (#2258).
	*/
	hasSettled = $state(false);
	/**
	 * Whether a `load` failed while `value` still holds what an earlier one
	 * read: the section draws it on, and says it may be out of date. Cleared
	 * only by a read that answers, so it holds while a retry is out.
	 */
	isOutOfDate = $state(false);

	constructor(initial: T) {
		this.value = initial;
	}

	#drew(): void {
		this.#hasRead = true;
		this.isOutOfDate = false;
	}

	async #run(function_: () => Promise<T>, failureMessage: string, isRead = true): Promise<boolean> {
		this.#generation += 1;
		this.error = '';
		this.isBusy = true;
		try {
			this.value = await function_();
			if (isRead) this.#drew();
			return true;
		} catch (error_) {
			if (error_ instanceof TypeError) this.error = CONNECTION_PROBLEM;
			else this.error = error_ instanceof Error ? error_.message : failureMessage;
			if (isRead && this.#hasRead) this.isOutOfDate = true;
			return false;
		} finally {
			this.isBusy = false;
			this.hasSettled = true;
		}
	}

	/*
	 * The read runs behind the drawn section, so a caller's next step never waits
	 * on it. An answer is dropped when a save or another load has started since,
	 * and waits while a person is part way through a field. `again` is the same
	 * read made once more, for when this one is what finds the signal gone.
	 */
	async #refreshBehind(
		read: () => Promise<unknown>,
		key: string | undefined,
		failureMessage: string,
		draw: (value: unknown) => Promise<void>,
		canRedraw: () => boolean,
		again: () => void
	): Promise<boolean> {
		this.#generation += 1;
		const generation = this.#generation;
		const writes = writesSoFar();
		const isStale = () => generation !== this.#generation || writes !== writesSoFar();
		this.error = '';
		this.hasSettled = true;
		try {
			const value = await read();
			if (isStale()) return false;
			whenAtRest(() => {
				if (!isStale() && canRedraw()) void draw(value).catch(() => {});
			});
			return true;
		} catch (error_) {
			if (!isRefusedRead(error_)) {
				beginRefresh()('failed');
				return false;
			}
			if (key !== undefined) dropHeld(key);
			if (generation === this.#generation) {
				this.error = error_ instanceof Error && error_.message ? error_.message : failureMessage;
			}
			return false;
		} finally {
			if (generation === this.#generation) readAgainWithSignal(this, again);
		}
	}

	/*
	 * With the signal back: a section that is drawn stays drawn, and what was
	 * read since is put in once the person is at rest, unless they have paged on.
	 */
	#loadAgain(function_: () => Promise<unknown>, failureMessage: string, options: SectionHold<unknown, T>): void {
		if (!this.#hasRead) {
			void this.load(function_, failureMessage, options);
			return;
		}
		const { hold: name, search = [], canRedraw = () => true } = options;
		const key = name === undefined ? undefined : holdKey(name, search);
		void this.#refreshBehind(function_, key, failureMessage, (value) => this.#draw(value, options), canRedraw, () =>
			this.#loadAgain(function_, failureMessage, options)
		);
	}

	async #draw(read: unknown, { select, apply }: SectionHold<unknown, T>): Promise<void> {
		this.value = select ? select(read) : (read as T);
		this.#drew();
		await apply?.(read);
	}

	async #load(
		function_: () => Promise<unknown>,
		failureMessage: string,
		options: SectionHold<unknown, T>
	): Promise<boolean> {
		const { hold: name, search = [], apply, canRedraw = () => true } = options;
		if (name === undefined && apply === undefined && options.select === undefined) {
			return this.#run(function_ as () => Promise<T>, failureMessage);
		}
		const select = options.select ?? ((read: unknown) => read as T);
		const read = async () => {
			const value = await (name === undefined ? function_() : sharedRead(holdKey(name, search), function_));
			return value;
		};
		const settle = async () => {
			const value = await read();
			await apply?.(value);
			return select(value);
		};
		if (name === undefined) return this.#run(settle, failureMessage);
		const key = holdKey(name, search);
		const held = key === this.#drawnKey ? undefined : heldRead<unknown>(key);
		this.#drawnKey = key;
		if (held === undefined) return this.#run(settle, failureMessage);
		const draw = (value: unknown) => this.#draw(value, options);
		void draw(held.value).catch(() => {});
		void this.#refreshBehind(read, key, failureMessage, draw, canRedraw, () => this.#loadAgain(function_, failureMessage, options));
		return true;
	}

	/**
	The failure to draw in place of the section: none while it draws what an
	earlier read brought.
	*/
	get errorInPlace(): string {
		return this.isOutOfDate ? '' : this.error;
	}

	/**
	 * Runs `function_`, storing what it resolves to as `value`. On a
	 * thrown `Error`, `error` becomes that error's own message; on
	 * anything else thrown, `error` becomes `failureMessage`, so a
	 * rejected non-Error never renders an empty error box.
	 */
	async load<R = T>(function_: () => Promise<R>, failureMessage: string, options?: SectionHold<R, T>): Promise<boolean>;
	async load(
		function_: () => Promise<unknown>,
		failureMessage: string,
		options: SectionHold<unknown, T> = {}
	): Promise<boolean> {
		const loading = this.#load(function_, failureMessage, options);
		const generation = this.#generation;
		try {
			return await loading;
		} finally {
			if (generation === this.#generation) readAgainWithSignal(this, () => this.#loadAgain(function_, failureMessage, options));
		}
	}

	/**
	 * Same as `load`, except a call while one is already in flight does
	 * nothing and reports failure -- a double click is one request.
	 */
	async mutate(function_: () => Promise<T>, failureMessage: string): Promise<boolean> {
		if (this.isBusy) return false;
		return this.#run(function_, failureMessage, false);
	}
}
