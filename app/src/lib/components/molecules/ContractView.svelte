<script lang="ts">
	import { fillProse } from '#lib/contract.js';
	import { termsBlocks, type TermsBlock } from '#lib/contractProse.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import ContractDetails from './ContractDetails.svelte';

	interface Properties {
		prose: string;
		/**
		 * What each detail is filled with. Left out where no Client's
		 * Contract is being read: each detail then shows its name.
		 */
		values?: Record<string, string>;
		/**
		 * One below the heading the Contract sits under.
		 */
		headingLevel?: 2 | 3 | 4;
	}

	let { prose, values, headingLevel = 3 }: Properties = $props();

	type Group = { kind: 'heading' | 'paragraph'; text: string } | { kind: 'list'; items: string[] };

	function grouped(blocks: readonly TermsBlock[]): Group[] {
		const groups: Group[] = [];
		for (const { kind, text } of blocks) {
			const last = groups.at(-1);
			if (kind !== 'bullet') groups.push({ kind, text });
			else if (last?.kind === 'list') last.items.push(text);
			else groups.push({ kind: 'list', items: [text] });
		}
		return groups;
	}

	// The layout is read before a value is filled in, so a value can never
	// start a section of its own.
	const groups = $derived(grouped(termsBlocks(prose)));
</script>

{#snippet words(text: string)}{#if values}{fillProse(text, values)}{:else}<ContractDetails {text} />{/if}{/snippet}

<div class="terms">
	{#each groups as group, index (index)}
		{#if group.kind === 'heading'}
			<Heading level={headingLevel} variant="card" text={fillProse(group.text, values ?? {})} />
		{:else if group.kind === 'list'}
			<ul>
				{#each group.items as item, at (at)}<li>{@render words(item)}</li>{/each}
			</ul>
		{:else}
			<p>{@render words(group.text)}</p>
		{/if}
	{/each}
</div>

<style>
	@layer components {
		.terms {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-3);
			max-inline-size: var(--measure);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.terms > :global(:is(h2, h3, h4):not(:first-child)) {
			margin-block-start: var(--space-3);
		}

		p,
		ul {
			margin: 0;
			/* A detail typed on several lines keeps them. */
			white-space: pre-line;
		}

		ul {
			display: grid;
			gap: var(--space-1);
			padding-inline-start: var(--space-5);
			list-style: disc;
		}
	}
</style>
