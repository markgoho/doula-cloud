<script lang="ts">
	/*
	 * What the act that led here did, above a page that does not read it
	 * itself (`gotoWithArrival`, #1785). A layout draws it before the page,
	 * so before its `<h1>`. The layout outlives the page, so leaving the
	 * page is what takes the message away.
	 */
	import { beforeNavigate } from '$app/navigation';
	import { takeArrival } from '#lib/outcome.js';
	import Notice from '#lib/components/atoms/Notice.svelte';

	let message = $state(takeArrival());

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
