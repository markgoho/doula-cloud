<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import PracticeIdField from '#lib/components/PracticeIdField.svelte';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { PRACTICE_ID_FIELD, readSegment, requiredField, sendSegmentPractice, type SegmentView } from '#lib/flags.js';

	const segmentId = $derived(page.params.segmentId ?? '');
	let practiceId = $state('');
</script>

<svelte:head><title>Add a Practice to a Segment – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Add a Practice to a Segment" load={() => readSegment(segmentId)}>
	{#snippet children(segment: SegmentView)}
		<StepUpChange
			heading="Add a Practice to {segment.name}"
			submitLabel="Add the Practice"
			back={{ href: resolve('/segments/[segmentId]', { segmentId }), label: `Back to ${segment.name}` }}
			check={() => requiredField(practiceId, 'Enter a Practice ID', PRACTICE_ID_FIELD)}
			send={(key) => sendSegmentPractice(segmentId, practiceId, true, key)}
			done={(changed: SegmentView) => ({
				heading: `${changed.practices.find((practice) => practice.id === practiceId.trim().toLowerCase())?.name ?? 'Practice'} added`
			})}
		>
			{#snippet children(errorFor)}
				{#if segment.flags.length > 0}
					<p>This turns on {segment.flags.join(', ')} for the Practice.</p>
				{/if}
				<PracticeIdField bind:value={practiceId} error={errorFor(PRACTICE_ID_FIELD)} />
			{/snippet}
		</StepUpChange>
	{/snippet}
</ReadScreen>
