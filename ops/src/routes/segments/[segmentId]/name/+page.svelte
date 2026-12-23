<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import SegmentNameField from '#lib/components/SegmentNameField.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { readSegment, requiredField, SEGMENT_NAME_FIELD, sendSegmentName, type SegmentView } from '#lib/flags.js';

	const segmentId = $derived(page.params.segmentId ?? '');
	let entered = $state<string>();
</script>

<svelte:head><title>Rename a Segment – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Rename a Segment" load={() => readSegment(segmentId)}>
	{#snippet children(segment: SegmentView)}
		{@const name = entered ?? segment.name}
		<StepUpChange
			heading="Rename {segment.name}"
			submitLabel="Rename the Segment"
			back={{ href: resolve('/segments/[segmentId]', { segmentId }), label: `Back to ${segment.name}` }}
			check={() => requiredField(name, 'Enter a name for the Segment', SEGMENT_NAME_FIELD)}
			send={(key) => sendSegmentName(segmentId, name, key)}
			done={(renamed: SegmentView) => ({
				heading: `${segment.name} is now ${renamed.name}`,
				next: { href: resolve('/segments/[segmentId]', { segmentId }), label: `Back to ${renamed.name}` }
			})}
		>
			{#snippet children(errorFor)}
				<SegmentNameField bind:value={() => name, (next) => (entered = next)} error={errorFor(SEGMENT_NAME_FIELD)} />
			{/snippet}
		</StepUpChange>
	{/snippet}
</ReadScreen>
