<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ListedPractices from '#lib/components/ListedPractices.svelte';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import { readSegment, type SegmentView } from '#lib/flags.js';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';

	const segmentId = $derived(page.params.segmentId ?? '');
</script>

<svelte:head><title>Segment – DoulaCloud operations</title></svelte:head>

<BackLink href={resolve('/segments')} label="Back to Segments" />
<ReadScreen title="Segment" load={() => readSegment(segmentId)}>
	{#snippet children(segment: SegmentView)}
		<stack-l space="var(--space-8)">
			<stack-l>
				<Heading level={1} text={segment.name} />
				<p><Link href={resolve('/segments/[segmentId]/name', { segmentId })} label="Rename" /></p>
			</stack-l>

			<ListedPractices
				practices={segment.practices}
				empty="No Practice is in this Segment."
				addHref={resolve('/segments/[segmentId]/practices/add', { segmentId })}
				removeHref={(practiceId) => resolve('/segments/[segmentId]/practices/[practiceId]/remove', { segmentId, practiceId })}
			/>

			<stack-l>
				<Heading level={2} text="Flags" />
				{#if segment.flags.length > 0}
					<ul class="rows" role="list">
						{#each segment.flags as flagKey (flagKey)}
							<li><Link href={resolve('/flags/[flagKey]', { flagKey })} label={flagKey} /></li>
						{/each}
					</ul>
					<p>Remove this Segment from every Flag before you delete it.</p>
				{:else}
					<p>No Flag lists this Segment.</p>
					<p><Link href={resolve('/segments/[segmentId]/delete', { segmentId })} label="Delete the Segment" /></p>
				{/if}
			</stack-l>
		</stack-l>
	{/snippet}
</ReadScreen>
