<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import FailedRead from '../FailedRead.svelte';
	import ClaimPaymentsScreen from './ClaimPaymentsScreen.svelte';
	import { _CLAIM_PAYMENTS_READ } from './+page.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
	const payments = new Streamed(() => data.read, { hold: 'claim-payments' });

	// A read that may work a second time is said inside the screen, beside
	// "Try again"; a refusal, a missing Practice or a locked one would only
	// fail again.
	const isRetryable = $derived(payments.failure === 'problem' || payments.failure === 'unavailable');

	async function retry() {
		await invalidate(_CLAIM_PAYMENTS_READ);
		await data.read;
	}
</script>

{#if payments.failure && !isRetryable}
	<FailedRead kind={payments.failure} />
{:else}
	<ClaimPaymentsScreen data={payments.value} isReading={payments.isPending} hasReadFailed={isRetryable} onRetry={retry} />
{/if}
