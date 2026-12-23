<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { CONTRACTS_READ, type VoidRequestsData } from '#lib/contract.js';
	import { LandedRoster } from '#lib/landedRoster.svelte.js';
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import FailedRead from '../FailedRead.svelte';
	import ContractsScreen from './ContractsScreen.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
	const contracts = new Streamed(() => data.read, { hold: 'contracts' });
	const queue = new Streamed<VoidRequestsData | undefined>(
		() => data.voidRequests ?? Promise.resolve({ isLoaded: true, value: undefined }),
		{ hold: 'contracts-queue' }
	);

	const isRetryable = $derived(contracts.failure === 'problem' || contracts.failure === 'unavailable');

	const roster = new LandedRoster(() => data.doulas);

	async function retry() {
		await invalidate(CONTRACTS_READ);
		await data.read;
	}
</script>

{#if contracts.failure && !isRetryable}
	<FailedRead kind={contracts.failure} />
{:else}
	<ContractsScreen
		data={contracts.value}
		isReading={contracts.isPending}
		hasReadFailed={isRetryable}
		onRetry={retry}
		isQueueExpected={data.voidRequests !== undefined}
		queue={queue.value}
		hasQueueFailed={queue.failure !== undefined}
		doulas={roster.doulas}
		isRosterLanded={roster.isLanded}
	/>
{/if}
