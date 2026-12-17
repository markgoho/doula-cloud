<script lang="ts">
	/*
	 * A component drawn as a settings panel draws it (#3617): inside the
	 * panel's context, so a Template takes the panel's heading level.
	 */
	import type { Component } from 'svelte';
	import { provideInPanel } from '#lib/panelContext.js';

	// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a test wrapper draws any component
	let { component: Drawn, props }: { component: Component<any>; props: Record<string, unknown> } = $props();

	provideInPanel();
</script>

<Drawn {...props} />
