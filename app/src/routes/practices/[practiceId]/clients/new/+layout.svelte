<script lang="ts">
	/*
	 * Intake (#466, #1611, ADR-0017): the add form, and the duplicate
	 * page a save with a match opens.
	 *
	 * ## Why the draft lives outside SvelteKit's load
	 *
	 * There is no server record until the save, so there is nothing for a
	 * `load` to return. `intakeDraft.svelte.ts` holds what has been typed
	 * and this layout opens it, seeded from what a Consultation Request
	 * handed over in module memory, which never touches the URL (#1829,
	 * `#lib/intakeHandoff.ts`). Its own `+layout.ts` is only the
	 * contractor gate (#1609).
	 *
	 * Intake reads nothing from the server before it asks (#1611): the
	 * form is the same at every Practice, and the Practice's own sections
	 * are asked from her record (#1610). So there is no skeleton here.
	 */
	import { untrack, type Snippet } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { intakeDraft } from '#lib/intakeDraft.svelte.js';
	import { intakeOrigin } from '#lib/intakeJourney.js';
	import { takeIntakeHandoff, takeIntakeRequest } from '#lib/intakeHandoff.js';
	import ContractorDoor from '../ContractorDoor.svelte';
	import type { LayoutProps as LayoutProperties } from './$types';

	// #1609: `+layout.ts` decided whether she is a contractor Doula.
	// `data` is optional for the same reason `clients/+page.svelte` gives:
	// a spec that renders this directly bypasses SvelteKit's load.
	let { data, children }: { data?: LayoutProperties['data']; children: Snippet } = $props();
	const isContractor = $derived(data?.isContractor ?? false);

	const practiceId = $derived(page.params.practiceId ?? '');

	/*
	 * `untrack`, because `start` READS the draft. Without this the effect
	 * depends on the given name, so it re-runs on every keystroke. The
	 * Practice is the only thing this should react to.
	 */
	$effect(() => {
		void practiceId;
		// The door asks nothing, so it opens no draft.
		if (isContractor) return;
		untrack(() => {
			// After a reload the module is empty, and this reads the draft
			// back from its mirror -- a request's values with
			// it, since `carry` mirrors them (#1829).
			intakeDraft.start(practiceId);
			if (data?.draft) intakeDraft.resume(data.draft);
			// Taken here, as the form mounts, and not in the door's load:
			// SvelteKit runs that load to preload a link the pointer rests
			// on, before the click that hands the values over. Only a
			// Consultation Request's "Add as a Client" hands anything over,
			// and it always passes the door, which has cleared the draft.
			// Always taken, so nothing is left over; used only when no other
			// screen opened intake, so a click that never arrived cannot
			// seed a later visit from the overview or the Clients list.
			const handedOver = takeIntakeHandoff(practiceId);
			// #1609: a link that opens the name question directly names the
			// screen it is on, and the name question's Back goes there. A
			// later visit that carries none -- the duplicate page's Back, a
			// reload -- keeps the one already read.
			const origin = intakeOrigin(page.url.searchParams);
			const requestId = takeIntakeRequest(practiceId);
			if (!origin) intakeDraft.carry(handedOver);
			intakeDraft.carryRequest(requestId);
			intakeDraft.origin = origin ?? intakeDraft.origin;
		});
	});
</script>

{#if isContractor}
	<ContractorDoor />
{:else}
	{@render children()}
{/if}
