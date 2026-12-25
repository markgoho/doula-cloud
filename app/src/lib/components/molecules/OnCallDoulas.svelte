<script lang="ts">
	import Link from '#lib/components/atoms/Link.svelte';
	import StaffName from '#lib/components/molecules/StaffName.svelte';
	import { callLink } from '#lib/contactDetails.js';
	import { personWords, type TonightHolder } from '#lib/onCall.js';

	interface Properties {
		doulas: readonly TonightHolder[];
		readerId?: string;
		/**
		 * Each number the BFF sent is a link that calls it. Left out where the
		 * whole row is a link already.
		 */
		canCall?: boolean;
	}

	let { doulas, readerId, canCall = false }: Properties = $props();
</script>

<span class="on-call">
	<span>On call</span>
	{#each doulas as doula, index (doula.staffId)}
		<span class="doula">
			<StaffName staffId={doula.staffId} name={personWords(doula.staffId, doula.name, readerId, true)} />
			{#if doula.phone && canCall}<Link {...callLink(doula.name, doula.phone)} icon="phone" />{/if}
			{#if index < doulas.length - 1}<span class="visually-hidden">,</span>{/if}
		</span>
	{/each}
</span>

<style>
	@layer components {
		.on-call {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0 var(--space-2);
			min-inline-size: 0;
		}

		.doula {
			display: inline-flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0 var(--space-2);
			min-inline-size: 0;
		}
	}
</style>
