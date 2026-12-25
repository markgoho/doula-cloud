<script lang="ts">
	import type { Snippet } from 'svelte';

	// A layout whose own bar needs 900px, for the route check's proof that it looks (#1553).
	let { children }: { children: Snippet } = $props();
</script>

<div class="bar"></div>
{@render children()}

<style>
	.bar {
		inline-size: 900px;
		block-size: 1px;
	}
</style>
