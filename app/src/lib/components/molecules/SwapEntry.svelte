<script lang="ts">
	/*
	 * One entry of a log of tinted cards whose body swaps for a form (#3030): the
	 * facts stay, and the note and its Buttons become the form on a deeper tint
	 * while it is open. Native-first: no dialog, no focus trap. The caller
	 * owns which entry is open and where focus goes on Cancel (the opener's
	 * `Button` `focusOnAppearing`), and puts the entries in a `<ul>`.
	 *
	 * The facts sit beside the body when the entry's own width holds both,
	 * and over it when it does not, so no query reads the window.
	 */
	import type { Snippet } from 'svelte';

	interface Properties {
		/**
		Lets a link (`#visit-<id>`) land on the entry, which takes focus there.
		*/
		id?: string;
		isOpen: boolean;
		facts: Snippet;
		/**
		The entry's acts, drawn in the left column under the facts, so the
		body holds only what the entry says.
		*/
		acts?: Snippet;
		/**
		Left out, a closed entry is its facts and acts alone.
		*/
		body?: Snippet;
		form: Snippet;
	}

	let { id, isOpen, facts, acts, body, form }: Properties = $props();
</script>

<li class="entry" {id} tabindex="-1">
	<div class="facts">
		{@render facts()}
		{#if acts}<div class="acts">{@render acts()}</div>{/if}
	</div>
	{#if isOpen}
		<div class="body open">{@render form()}</div>
	{:else if body}
		<div class="body">{@render body()}</div>
	{/if}
</li>

<style>
	@layer components {
		.entry {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-6);
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		.facts {
			display: grid;
			flex: 0 1 auto;
			align-content: start;
			gap: var(--space-1);
			min-inline-size: 0;
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-4);
		}

		.body {
			display: grid;
			flex: 1000 1 28rem;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-3);
			justify-items: start;
			align-content: start;
			min-inline-size: 0;
		}

		.body.open {
			justify-items: stretch;
			padding: var(--space-4) var(--space-3);
			border-radius: var(--radius-card);
			/* The page's own surface, so a question's gray track and boxes show on it. */
			background-color: var(--color-surface-bright);
		}
	}
</style>
