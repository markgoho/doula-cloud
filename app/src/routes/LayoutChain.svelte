<script lang="ts">
	/*
	 * A route's page inside the layouts it ships inside, outermost first, for
	 * the continuum check and the drag surface (#1553). See `routeLayouts.ts`.
	 */
	import type { Component, Snippet } from 'svelte';
	import Self from './LayoutChain.svelte';

	let { layouts, page: Page }: { layouts: readonly Component<{ children: Snippet }>[]; page: Component } = $props();

	const Layout = $derived(layouts[0]);
</script>

{#if Layout}
	<Layout><Self layouts={layouts.slice(1)} page={Page} /></Layout>
{:else}
	<Page />
{/if}
