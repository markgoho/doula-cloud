<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import PracticeIdField from '#lib/components/PracticeIdField.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { PRACTICE_ID_FIELD, requiredField, sendFlagPractice, type FlagView } from '#lib/flags.js';

	const flagKey = $derived(page.params.flagKey ?? '');
	let practiceId = $state('');
</script>

<svelte:head><title>Add a Practice to a Flag – DoulaCloud operations</title></svelte:head>

<StepUpChange
	heading="Add a Practice to {flagKey}"
	submitLabel="Add the Practice"
	back={{ href: resolve('/flags/[flagKey]', { flagKey }), label: `Back to ${flagKey}` }}
	check={() => requiredField(practiceId, 'Enter a Practice ID', PRACTICE_ID_FIELD)}
	send={(key) => sendFlagPractice(flagKey, practiceId, true, key)}
	done={(flag: FlagView) => ({
		heading: `${flag.practices.find((practice) => practice.id === practiceId.trim().toLowerCase())?.name ?? 'Practice'} added`
	})}
>
	{#snippet children(errorFor)}
		<PracticeIdField bind:value={practiceId} error={errorFor(PRACTICE_ID_FIELD)} />
	{/snippet}
</StepUpChange>
