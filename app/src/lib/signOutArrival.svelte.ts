/**
 * What a page a sign-out lands on says about it (#4110): "Signed out" once,
 * or that the session ended by itself (#757), never both. A sign-out the
 * person pressed wins, because "we signed you out" is untrue of it.
 *
 * Read after each navigation and not at init alone: the page can already be
 * on screen when the message arrives (signup, and the portal's sign-in page
 * after `refreshAll`), and Back can bring the person to it again.
 */
import { onMount } from 'svelte';
import { afterNavigate } from '$app/navigation';
import { page } from './appState.svelte.js';
import { takeOutcome } from './outcome.js';
import { didSessionEnd } from './sessionEnded.js';

export class SignOutArrival {
	#outcome = $state<string | undefined>();
	#didSignOut = $state(false);
	readonly #hasSessionEnded = $derived(!this.#didSignOut && didSessionEnd(page.url));

	/**
	Called while a component starts.
	*/
	constructor() {
		afterNavigate(() => {
			this.#outcome = takeOutcome(page.url);
			this.#didSignOut = this.#outcome !== undefined;
		});
		onMount(() => {
			// A page restored from the back/forward cache comes back as it was left.
			const forget = (event: PageTransitionEvent) => {
				if (event.persisted) this.clear();
			};
			addEventListener('pageshow', forget);
			return () => removeEventListener('pageshow', forget);
		});
	}

	get outcome(): string | undefined {
		return this.#outcome;
	}

	get hasSessionEnded(): boolean {
		return this.#hasSessionEnded;
	}

	/**
	Called as the next act starts, so the status never sits beside what that act says.
	*/
	clear(): void {
		this.#outcome = undefined;
	}
}
