<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { countOf, readSegment, sendSegmentDeletion, type SegmentDeleted, type SegmentView } from '#lib/flags.js';

	const segmentId = $derived(page.params.segmentId ?? '');
</script>

<svelte:head><title>Delete a Segment – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Delete a Segment" load={() => readSegment(segmentId)}>
	{#snippet children(segment: SegmentView)}
		<StepUpChange
			heading="Delete {segment.name}"
			submitLabel="Delete the Segment"
			back={{ href: resolve('/segments/[segmentId]', { segmentId }), label: `Back to ${segment.name}` }}
			send={(key) => sendSegmentDeletion(segmentId, key)}
			done={(deleted: SegmentDeleted) => ({
				heading: `${deleted.name} deleted`,
				next: { href: resolve('/segments'), label: 'Back to Segments' }
			})}
		>
			<p>
				The Segment has {countOf(segment.practices.length, 'Practice')} in it. The Practices are not changed. A deleted
				Segment cannot be brought back.
			</p>
		</StepUpChange>
	{/snippet}
</ReadScreen>
