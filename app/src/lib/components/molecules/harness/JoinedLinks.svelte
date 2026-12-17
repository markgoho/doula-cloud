<script lang="ts">
	import Link from '#lib/components/atoms/Link.svelte';
	import JoinedChoices from '../JoinedChoices.svelte';

	let { label, labels, chosen, isRow = false }: { label: string; labels: readonly string[]; chosen: string; isRow?: boolean } = $props();
</script>

<JoinedChoices {label} {isRow}>
	{#each labels as item (item)}
		<Link href="#{item}" label={item} variant="part" current={item === chosen} />
	{/each}
</JoinedChoices>
