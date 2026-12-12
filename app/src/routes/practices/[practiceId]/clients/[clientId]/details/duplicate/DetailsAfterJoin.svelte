<script lang="ts">
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import { KEPT_STAYS } from './readableChanges.js';

	let { name, rows }: { name: string; rows: SummaryListRow[] } = $props();
</script>

<stack-l space="var(--space-3)">
	<Heading level={2} variant="section" text={`${name}'s details after the join`} />
	<Text step="body-sm" tone="muted" text={KEPT_STAYS} />
	<SummaryList {rows} />
</stack-l>
