<script lang="ts">
	// PROTOTYPE (#3937): the Visits that used hours, each with the length already on it.
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import { amountOf, hourWord, type CareVisit } from './walk.svelte.js';

	let { visits, hasKinds = false }: { visits: readonly CareVisit[]; hasKinds?: boolean } = $props();
</script>

<ul>
	{#each visits as visit (visit.id)}
		<li>
			<Avatar personId={visit.doula} size="md" />
			<span class="words">
				<strong>{hourWord(amountOf(visit.minutes ?? 0))}{hasKinds && visit.kind === 'night' ? ', night' : ''}</strong>
				<span class="quiet">{visit.when}</span>
				<span class="quiet">{visit.doula}</span>
			</span>
		</li>
	{/each}
</ul>

<style>
	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
		gap: var(--space-5);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
	}

	.words {
		display: grid;
		min-inline-size: 0;
	}

	.quiet {
		color: var(--color-on-surface-variant);
	}
</style>
