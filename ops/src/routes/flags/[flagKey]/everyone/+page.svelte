<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import StepUpChange from '#lib/components/StepUpChange.svelte';
	import { listedOn, readFlag, sendFlagEveryone, type FlagView } from '#lib/flags.js';

	const flagKey = $derived(page.params.flagKey ?? '');
	const back = $derived({ href: resolve('/flags/[flagKey]', { flagKey }), label: `Back to ${flagKey}` });
</script>

<svelte:head><title>Flag for everyone – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Flag for everyone" load={() => readFlag(flagKey)}>
	{#snippet children(flag: FlagView)}
		{@const listed = listedOn(flag.practices.length, flag.segments.length)}
		{@const turning = flag.onForEveryone ? 'off' : 'on'}
		<StepUpChange
			heading="Check before you turn {flag.key} {turning} for everyone"
			submitLabel="Turn {turning} for everyone"
			{back}
			send={(key) => sendFlagEveryone(flagKey, !flag.onForEveryone, key)}
			done={(changed: FlagView) => ({ heading: `${changed.key} is ${changed.onForEveryone ? 'on' : 'off'} for everyone` })}
		>
			<p>{flag.description}</p>
			{#if !flag.onForEveryone}
				<p>Every Practice gets this from its next request.</p>
			{:else if listed}
				<p>It stays on for the {listed} listed on this Flag. Remove those too to turn it off completely.</p>
			{:else}
				<p>Every Practice loses this from its next request.</p>
			{/if}
		</StepUpChange>
	{/snippet}
</ReadScreen>
