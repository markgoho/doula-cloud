<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { countOf, readFlag, requiredField, SEGMENT_FIELD, sendFlagSegment, type FlagView } from '#lib/flags.js';
	import Select from '$ui/atoms/Select.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';

	const flagKey = $derived(page.params.flagKey ?? '');
	let segmentId = $state('');
</script>

<svelte:head><title>Add a Segment to a Flag – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Add a Segment to a Flag" load={() => readFlag(flagKey)}>
	{#snippet children(flag: FlagView)}
		<StepUpChange
			heading="Add a Segment to {flagKey}"
			submitLabel="Add the Segment"
			back={{ href: resolve('/flags/[flagKey]', { flagKey }), label: `Back to ${flagKey}` }}
			check={() => requiredField(segmentId, 'Choose a Segment', SEGMENT_FIELD)}
			send={(key) => sendFlagSegment(flagKey, segmentId, true, key)}
			done={() => ({ heading: `${flag.otherSegments.find((segment) => segment.id === segmentId)?.name ?? 'Segment'} added` })}
		>
			{#snippet children(errorFor)}
				{#if flag.onForEveryone}
					<p>This Flag is on for everyone, so nothing changes for the Segment now.</p>
				{:else}
					<p>{flagKey} will be on for every Practice in the Segment, including any added to it later.</p>
				{/if}
				<LabeledField id={SEGMENT_FIELD} label="Segment" error={errorFor(SEGMENT_FIELD)}>
					{#snippet children({ id, describedBy, invalid })}
						<Select
							{id}
							{describedBy}
							{invalid}
							placeholder="Choose a Segment"
							options={flag.otherSegments.map((segment) => ({
								value: segment.id,
								label: `${segment.name}, ${countOf(segment.practiceCount, 'Practice')}`
							}))}
							bind:value={segmentId}
						/>
					{/snippet}
				</LabeledField>
			{/snippet}
		</StepUpChange>
	{/snippet}
</ReadScreen>
