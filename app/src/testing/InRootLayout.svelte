<script lang="ts">
	/*
	 * A screen drawn inside the root layout, as the app draws the first page of
	 * a visit (#4661): what the layout sets up is set up in the app's own order.
	 */
	import type { Component } from 'svelte';
	import Layout from '../routes/+layout.svelte';

	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a test wrapper draws any component
	let { component: Drawn, props }: { component: Component<any>; props: Record<string, unknown> } = $props();
</script>

<Layout>
	<Drawn {...props} />
</Layout>
