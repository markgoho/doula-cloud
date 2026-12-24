<script lang="ts">
	import { resolve } from '$app/paths';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import { countOf, readSegments, type SegmentList } from '#lib/flags.js';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
</script>

<svelte:head><title>Segments – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Segments" load={() => readSegments()}>
	{#snippet children(segments: SegmentList)}
		<Heading level={1} text="Segments" />
		<p class="sub">A Segment is a named list of Practices. Add one to a Flag to turn it on for all of them.</p>
		{#if segments.items.length > 0}
			<ul class="rows" role="list">
				{#each segments.items as segment (segment.id)}
					<li>
						<stack-l space="var(--space-2)">
							<p class="name"><Link href={resolve('/segments/[segmentId]', { segmentId: segment.id })} label={segment.name} /></p>
							<p>{countOf(segment.practiceCount, 'Practice')}</p>
							{#if segment.flags.length > 0}<p>Flags: {segment.flags.join(', ')}</p>{/if}
						</stack-l>
					</li>
				{/each}
			</ul>
			<p><Link href={resolve('/segments/add')} label="Create a Segment" icon="plus" /></p>
		{:else}
			<EmptyState message="No Segments yet." action={{ label: 'Create a Segment', href: resolve('/segments/add') }} />
		{/if}
	{/snippet}
</ReadScreen>

<style>
	.name {
		font-weight: var(--font-weight-semibold);
	}
</style>
