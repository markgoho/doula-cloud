<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import { billNextPayer, type ClaimNextPayer, type ClaimReference } from '../claim.js';

	interface Properties {
		payers: readonly ClaimNextPayer[];
		isCorrection: boolean;
		reference: ClaimReference;
	}

	let { payers, isCorrection, reference }: Properties = $props();

	let workingOn = $state('');
	let refusal = $state('');

	const rows = $derived(
		payers.flatMap((payer) => payer.serviceDates.map((day) => ({ label: formatCalendarDay(day), value: payer.payerName })))
	);
	const isWithdrawnFirst = $derived(payers.some((payer) => payer.withdrawFirst));

	async function bill(payer: ClaimNextPayer) {
		refusal = '';
		workingOn = payer.payerId;
		const result = await billNextPayer(reference, payer.payerId);
		workingOn = '';
		if ('refusal' in result) {
			refusal = result.refusal;
			return;
		}
		await goto(resolve('/practices/[practiceId]/engagements/[engagementId]/claims/[claimId]', { ...reference, claimId: result.claim.claimId }));
	}
</script>

<section class="next" aria-labelledby="next-payer"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={2} variant="section" id="next-payer" text="Payer now" />
	<SummaryList {rows} />
	{#if isWithdrawnFirst}
		<Text text={isCorrection ? 'Drop this correction and withdraw the Claim first.' : 'Withdraw this Claim first.'} />
	{:else}
		{#each payers as payer (payer.payerId)}
			<div>
				<Button
					label="Draft a Claim for {payer.payerName}"
					variant="secondary"
					loading={workingOn === payer.payerId}
					onClick={() => bill(payer)}
				/>
			</div>
		{/each}
	{/if}
	{#if refusal}
		<Notice variant="error" message={refusal} isFocusedOnAppear />
	{/if}
</section>

<style>
	@layer components {
		.next {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}
	}
</style>
