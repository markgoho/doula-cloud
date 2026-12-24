<script lang="ts">
	/*
	 * The Settings list beside its panel as a route draws it: the layout and,
	 * inside it, the page at the address. The continuum sweep and the route's
	 * spec mount this, because a layout cannot be mounted without its children.
	 */
	import Layout from './+layout.svelte';
	import Page from './+page.svelte';
</script>

<Layout><Page /></Layout>
