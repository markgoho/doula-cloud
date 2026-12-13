<script lang="ts">
	import StatePage from '../StatePage.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
</script>

<StatePage {data} />
