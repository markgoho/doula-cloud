<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { listedPracticeLabel, readFlag, sendFlagPractice, type FlagView } from '#lib/flags.js';

	const flagKey = $derived(page.params.flagKey ?? '');
	const practiceId = $derived(page.params.practiceId ?? '');
</script>

<svelte:head><title>Remove a Practice from a Flag – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Remove a Practice from a Flag" load={() => readFlag(flagKey)}>
	{#snippet children(flag: FlagView)}
		{@const practice = flag.practices.find((listed) => listed.id === practiceId)}
		{@const name = practice ? listedPracticeLabel(practice) : 'this Practice'}
		<StepUpChange
			heading="Remove {name} from {flagKey}"
			submitLabel="Remove the Practice"
			back={{ href: resolve('/flags/[flagKey]', { flagKey }), label: `Back to ${flagKey}` }}
			send={(key) => sendFlagPractice(flagKey, practiceId, false, key)}
			done={() => ({ heading: `${practice?.name ?? 'Practice'} removed` })}
		>
			{#if flag.onForEveryone}
				<p>This Flag is on for everyone, so it stays on for {name}.</p>
			{:else}
				<p>This Flag turns off for {name}, unless a Segment on it includes the Practice.</p>
			{/if}
		</StepUpChange>
	{/snippet}
</ReadScreen>
