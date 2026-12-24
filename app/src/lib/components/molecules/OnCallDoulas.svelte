<script lang="ts">
	import StaffName from '#lib/components/molecules/StaffName.svelte';
	import { personWords, type TonightHolder } from '#lib/onCall.js';

	interface Properties {
		doulas: readonly TonightHolder[];
		readerId?: string;
	}

	let { doulas, readerId }: Properties = $props();
</script>

<span class="on-call">
	<span>On call</span>
	{#each doulas as doula, index (doula.staffId)}
		<span class="doula">
			<StaffName staffId={doula.staffId} name={personWords(doula.staffId, doula.name, readerId, true)} />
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
			min-inline-size: 0;
		}
	}
</style>
