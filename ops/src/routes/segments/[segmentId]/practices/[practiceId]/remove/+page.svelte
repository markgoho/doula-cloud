<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { listedPracticeLabel, readSegment, sendSegmentPractice, type SegmentView } from '#lib/flags.js';

	const segmentId = $derived(page.params.segmentId ?? '');
	const practiceId = $derived(page.params.practiceId ?? '');
</script>

<svelte:head><title>Remove a Practice from a Segment – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Remove a Practice from a Segment" load={() => readSegment(segmentId)}>
	{#snippet children(segment: SegmentView)}
		{@const practice = segment.practices.find((listed) => listed.id === practiceId)}
		<StepUpChange
			heading="Remove {practice ? listedPracticeLabel(practice) : 'this Practice'} from {segment.name}"
			submitLabel="Remove the Practice"
			back={{ href: resolve('/segments/[segmentId]', { segmentId }), label: `Back to ${segment.name}` }}
			send={(key) => sendSegmentPractice(segmentId, practiceId, false, key)}
			done={() => ({ heading: `${practice?.name ?? 'Practice'} removed` })}
		>
			{#if segment.flags.length > 0}
				<p>This turns off {segment.flags.join(', ')} for the Practice, unless it is on another way.</p>
			{:else}
				<p>No Flag lists this Segment, so nothing changes for the Practice.</p>
			{/if}
		</StepUpChange>
	{/snippet}
</ReadScreen>
