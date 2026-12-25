<script lang="ts">
	/*
	 * What the act that led here did, above a page that does not read it
	 * itself (`gotoWithArrival`, #1785). A layout draws it before the page,
	 * so before its `<h1>`. The layout outlives the page, so leaving the
	 * page is what takes the message away.
	 */
	import { untrack } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { takeArrival } from '#lib/outcome.js';
	import Notice from '#lib/components/atoms/Notice.svelte';

	interface Properties {
		/**
		A message to draw with no act behind it, for the style guide.
		*/
		sample?: string;
	}

	const { sample }: Properties = $props();

	let message = $state(untrack(() => sample) ?? takeArrival());

	beforeNavigate(() => {
		message = undefined;
	});
</script>

{#if message}
	<div>
		<Notice variant="status" {message} isFocusedOnAppear />
	</div>
{/if}

<style>
	@layer components {
		div {
			padding-block-start: var(--space-section);
			padding-inline: var(--page-gutter);
		}
	}
</style>
