<script lang="ts">
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import { onMount } from 'svelte';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { readNotices, type ClearinghouseNotices } from '../clearinghouseNotices.ts';
	import StediNotice from './StediNotice.svelte';

	let { onsignedout, fetcher = fetch }: { onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const read = new CheckRead<ClearinghouseNotices>(() => onsignedout());

	onMount(() => read.load(() => readNotices(fetcher)));
</script>

<ErrorSummary errors={read.errors} />

{#if read.value}
	{#if read.value.items.length === 0}
		<p>No notices to send.</p>
	{:else}
		{#if read.value.total > read.value.items.length}
			<p>Oldest {read.value.items.length} of {read.value.total}</p>
		{/if}
		<ul class="rows" role="list">
			{#each read.value.items as notice (notice.id)}
				<li><StediNotice {notice} {onsignedout} {fetcher} /></li>
			{/each}
		</ul>
	{/if}
{/if}
