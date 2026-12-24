<!-- The Practices a Flag or a Segment lists, each with the way to take it off. -->
<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import { resolve } from '$app/paths';
	import { listedPracticeLabel, type ListedPractice } from '../flags.ts';

	let {
		practices,
		empty,
		addHref,
		removeHref
	}: { practices: ListedPractice[]; empty: string; addHref: string; removeHref: (practiceId: string) => string } = $props();
</script>

<stack-l>
	<Heading level={2} text="Practices" />
	{#if practices.length > 0}
		<ul class="rows" role="list">
			{#each practices as practice (practice.id)}
				{@const name = listedPracticeLabel(practice)}
				<li>
					<cluster-l align="center">
						{#if practice.deleted}
							<span>{name}</span>
						{:else}
							<Link href={resolve('/practices/(browse)/[practiceId]', { practiceId: practice.id })} label={name} />
						{/if}
						<Link href={removeHref(practice.id)} label="Remove" ariaLabel="Remove {name}" />
					</cluster-l>
				</li>
			{/each}
		</ul>
	{:else}
		<p>{empty}</p>
	{/if}
	<p><Link href={addHref} label="Add a Practice" icon="plus" /></p>
</stack-l>
