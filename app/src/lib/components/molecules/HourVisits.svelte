<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import { usedWords } from '#lib/hours.js';
	import type { HourVisit } from './HourVisits.types.js';

	/*
	 * The Visits that used an Engagement's hours (#4283): how long, when, and
	 * which Doula. A long list shows its newest and the rest on request.
	 */
	interface Properties {
		visits: readonly HourVisit[];
		/**
		"Visits" for Staff, "visits" for a Client.
		*/
		noun: 'Visits' | 'visits';
		act?: Snippet<[HourVisit]>;
	}

	let { visits, noun, act }: Properties = $props();

	const FIRST = 12;
	const instanceId = $props.id();
	let isAllShown = $state(false);
	let list = $state<HTMLElement>();

	const shown = $derived(isAllShown || visits.length <= FIRST ? visits : visits.slice(0, FIRST));

	async function showAll() {
		isAllShown = true;
		await tick();
		(list!.children[FIRST] as HTMLElement).focus();
	}
</script>

<div class="block">
	<ul bind:this={list}>
		{#each shown as visit (visit.visitId)}
			<li id="{instanceId}-{visit.visitId}" tabindex="-1">
				<Avatar personId={visit.personId} pictureOf={visit.pictureOf} size="md" />
				<span class="words">
					<strong>{usedWords(visit.minutes, visit.kind)}</strong>
					<span class="quiet">{#if visit.when}<time datetime={visit.at}>{visit.when}</time>{:else}No date{/if}</span>
					<span class="quiet">{visit.name}</span>
				</span>
				{@render act?.(visit)}
			</li>
		{/each}
	</ul>
	{#if shown.length < visits.length}
		<div><Button label="Show all {visits.length} {noun}" variant="secondary" onClick={showAll} /></div>
	{/if}
</div>

<style>
	@layer components {
		.block {
			display: grid;
			gap: var(--space-5);
		}

		ul {
			display: grid;
			/* tokens:ignore -- a Visit's day and time on one line beside its circle. */
			grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
			gap: var(--space-5);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		li {
			display: flex;
			align-items: flex-start;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		.words {
			display: grid;
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.quiet {
			color: var(--color-on-surface-variant);
		}
	}
</style>
