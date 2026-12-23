<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { countOf, readFlag, sendFlagSegment, type FlagView } from '#lib/flags.js';

	const flagKey = $derived(page.params.flagKey ?? '');
	const segmentId = $derived(page.params.segmentId ?? '');
</script>

<svelte:head><title>Remove a Segment from a Flag – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Remove a Segment from a Flag" load={() => readFlag(flagKey)}>
	{#snippet children(flag: FlagView)}
		{@const segment = flag.segments.find((listed) => listed.id === segmentId)}
		<StepUpChange
			heading="Remove {segment?.name ?? 'this Segment'} from {flagKey}"
			submitLabel="Remove the Segment"
			back={{ href: resolve('/flags/[flagKey]', { flagKey }), label: `Back to ${flagKey}` }}
			send={(key) => sendFlagSegment(flagKey, segmentId, false, key)}
			done={() => ({ heading: `${segment?.name ?? 'Segment'} removed` })}
		>
			{#if flag.onForEveryone}
				<p>This Flag is on for everyone, so it stays on for every Practice in the Segment.</p>
			{:else}
				<p>
					This Flag turns off for the {countOf(segment?.practiceCount ?? 0, 'Practice')} in the Segment, except any listed
					on it another way.
				</p>
			{/if}
		</StepUpChange>
	{/snippet}
</ReadScreen>
