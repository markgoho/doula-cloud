<script lang="ts">
	import StatePage from '../StatePage.svelte';
	import Calculator from './Calculator.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
</script>

<StatePage {data}>
	{#snippet calculator()}
		<Calculator fees={data.fees} />
	{/snippet}
</StatePage>
