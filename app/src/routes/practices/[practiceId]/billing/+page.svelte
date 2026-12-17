<script lang="ts">
	/*
	 * Credits is under Settings (#3617); this address redirects in +page.ts,
	 * so this is drawn only for the instant before the redirect lands.
	 */
	import ListPage from '#lib/components/templates/ListPage.svelte';
</script>

{#snippet nothing()}{/snippet}

<ListPage title="Credits" read={{ status: 'loading', label: 'Opening Credits' }} content={nothing} />
