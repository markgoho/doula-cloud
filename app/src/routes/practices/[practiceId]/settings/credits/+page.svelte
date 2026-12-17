<script lang="ts">
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import FailedRead from '../../FailedRead.svelte';
	import CreditsScreen from './CreditsScreen.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
	const balance = new Streamed(() => data.read, { hold: 'credits' });
</script>

{#snippet nothing()}{/snippet}

{#if balance.failure}
	<FailedRead kind={balance.failure} />
{:else if balance.value}
	<CreditsScreen data={{ ...data, ...balance.value }} />
{:else}
	<ListPage title="Credits" read={{ status: 'loading', label: 'Loading your Credits' }} content={nothing} />
{/if}
