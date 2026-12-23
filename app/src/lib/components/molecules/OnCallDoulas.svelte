<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';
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
			<Avatar size="xs" personId={doula.staffId} pictureOf={doula.staffId} />
			<span class="name">{personWords(doula.staffId, doula.name, readerId, true)}</span>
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
			align-items: center;
			gap: var(--space-1);
			min-inline-size: 0;
		}

		.name {
			color: var(--color-on-surface);
			overflow-wrap: anywhere;
		}
	}
</style>
