<!-- A record's facts under short headings. The caller lays the groups out. -->
<script lang="ts">
	import type { FactGroup, GroupedFact } from '../factGroup.ts';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';

	let { groups }: { groups: FactGroup[] } = $props();
</script>

{#each groups as group (group.heading)}
	<section>
		<Heading level={2} variant="card" text={group.heading} />
		<SummaryList rows={group.rows} isCompact>
			{#snippet value(row: GroupedFact)}
				{#if row.href}<Link href={row.href} label={row.value} />{:else}{row.value}{/if}
			{/snippet}
		</SummaryList>
	</section>
{/each}

<style>
	@layer components {
		section {
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}
	}
</style>
