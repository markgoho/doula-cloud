<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import PracticeIdField from '#lib/components/PracticeIdField.svelte';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { PRACTICE_ID_FIELD, readFlag, requiredField, sendFlagPractice, type FlagView } from '#lib/flags.js';

	const flagKey = $derived(page.params.flagKey ?? '');
	let practiceId = $state('');
</script>

<svelte:head><title>Add a Practice to a Flag – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Add a Practice to a Flag" load={() => readFlag(flagKey)}>
	{#snippet children(flag: FlagView)}
		<StepUpChange
			heading="Add a Practice to {flagKey}"
			submitLabel="Add the Practice"
			back={{ href: resolve('/flags/[flagKey]', { flagKey }), label: `Back to ${flagKey}` }}
			check={() => requiredField(practiceId, 'Enter a Practice ID', PRACTICE_ID_FIELD)}
			send={(key) => sendFlagPractice(flagKey, practiceId, true, key)}
			done={(changed: FlagView) => ({
				heading: `${changed.practices.find((practice) => practice.id === practiceId.trim().toLowerCase())?.name ?? 'Practice'} added`
			})}
		>
			{#snippet children(errorFor)}
				{#if flag.onForEveryone}
					<p>This Flag is on for everyone, so nothing changes for the Practice now.</p>
				{:else}
					<p>{flagKey} will be on for the Practice from its next request.</p>
				{/if}
				<PracticeIdField bind:value={practiceId} error={errorFor(PRACTICE_ID_FIELD)} />
			{/snippet}
		</StepUpChange>
	{/snippet}
</ReadScreen>
