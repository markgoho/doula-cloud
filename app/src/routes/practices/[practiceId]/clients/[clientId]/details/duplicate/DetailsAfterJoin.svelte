<script lang="ts">
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import { KEPT_STAYS } from './readableChanges.js';

	let {
		name,
		rows,
		kept,
		closed
	}: { name: string; rows: SummaryListRow[]; kept?: string; closed?: string } = $props();
</script>

<stack-l space="var(--space-5)">
	{#if kept && closed}
		<SummaryList
			rows={[
				{ label: 'Record kept', value: kept },
				{ label: 'Record closed', value: closed }
			]}
		/>
	{/if}
	<stack-l space="var(--space-3)">
		<Heading level={2} variant="section" text={`${name}'s details after the join`} />
		<Text step="body-sm" tone="muted" text={KEPT_STAYS} />
		<SummaryList {rows} />
	</stack-l>
</stack-l>
