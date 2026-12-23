<script lang="ts">
	import { resolve } from '$app/paths';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import { flagState, issueLink, readFlags, type FlagList } from '#lib/flags.js';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
</script>

<svelte:head><title>Flags – DoulaCloud operations</title></svelte:head>

<ReadScreen title="Flags" load={() => readFlags()}>
	{#snippet children(flags: FlagList)}
		<Heading level={1} text="Flags" />
		<ul class="rows" role="list">
			{#each flags.items as flag (flag.key)}
				<li>
					<stack-l space="var(--space-2)">
						<p class="name"><Link href={resolve('/flags/[flagKey]', { flagKey: flag.key })} label={flag.key} /></p>
						<p>{flag.description}</p>
						<p>{flagState(flag)}</p>
						<p>Issue <Link {...issueLink(flag.issue)} /></p>
					</stack-l>
				</li>
			{/each}
		</ul>
	{/snippet}
</ReadScreen>

<style>
	.name {
		font-weight: var(--font-weight-semibold);
	}
</style>
