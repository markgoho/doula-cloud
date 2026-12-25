import { untrack } from 'svelte';
import { isUnsettledOrSent, isSaidOf, refusalOf, takeRefused, unsentState } from './unsentWrites.svelte.js';

interface KeptChange {
	visitId: string;
	/**
	The service has all of it.
	*/
	onSent: () => void;
	/**
	 * The service would not have it, in its own words, and nothing of it waits on the
	 * device any more: the form is to be opened again with what was typed.
	 */
	onRefused: (words: string) => void;
	/**
	Whether the form can be opened again now. Where it can't, the Visit leads to the choice.
	*/
	canReopen?: () => boolean;
}

/**
 * Follows one change to a Visit that was let go before the service answered (#4763).
 * Called as the component that holds its form is set up; `follow` starts on a change,
 * in place of the last.
 */
export function keptVisitChange(): { follow: (change: KeptChange) => void } {
	let followed = $state.raw<KeptChange>();

	async function reopen({ visitId, onRefused }: KeptChange) {
		const words = await takeRefused(visitId);
		if (words !== undefined) onRefused(words);
	}

	$effect(() => {
		if (followed === undefined) return;
		const change = followed;
		const writes = unsentState.writes.filter((write) => isSaidOf(write, change.visitId));
		if (writes.some((write) => !isUnsettledOrSent(write))) return;
		const isRefused = writes.some((write) => refusalOf(write) !== undefined);
		const isSent = writes.every((write) => write.sent !== undefined);
		untrack(() => {
			followed = undefined;
			if (isSent) change.onSent();
			else if (isRefused && (change.canReopen?.() ?? true)) void reopen(change);
		});
	});

	return {
		follow(change) {
			followed = change;
		}
	};
}
