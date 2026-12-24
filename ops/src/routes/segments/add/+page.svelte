<script lang="ts">
	import { resolve } from '$app/paths';
	import SegmentNameField from '#lib/components/SegmentNameField.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { requiredField, SEGMENT_NAME_FIELD, sendSegment, type SegmentView } from '#lib/flags.js';

	let name = $state('');
</script>

<svelte:head><title>Create a Segment – DoulaCloud operations</title></svelte:head>

<StepUpChange
	heading="Create a Segment"
	submitLabel="Create the Segment"
	back={{ href: resolve('/segments'), label: 'Back to Segments' }}
	check={() => requiredField(name, 'Enter a name for the Segment', SEGMENT_NAME_FIELD)}
	send={(key) => sendSegment(name, key)}
	done={(segment: SegmentView) => ({
		heading: `${segment.name} created`,
		next: { href: resolve('/segments/[segmentId]', { segmentId: segment.id }), label: `Go to ${segment.name}` }
	})}
>
	{#snippet children(errorFor)}
		<SegmentNameField bind:value={name} error={errorFor(SEGMENT_NAME_FIELD)} />
	{/snippet}
</StepUpChange>
