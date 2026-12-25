<script lang="ts">
	/*
	 * The Contracts an Engagement's current one replaced, kept in its Contract
	 * section as history (#2958). Each is a voided Contract with its own
	 * `#contract-<id>` anchor, which is where the Contracts list's row for it
	 * opens: the day it was voided, who voided it, and the reason on the
	 * request an Owner or an Admin granted, where there was one.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import { PREVIOUS_CONTRACT_PDF_NOTICE } from '#lib/components/molecules/ContractStatus.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import type { EarlierContract } from '#lib/contract.js';
	import { formatInstantThisYear } from '#lib/dates.js';

	interface Properties {
		earlier: readonly EarlierContract[];
		timeZone: string;
		/**
		Downloads the signed Contract the Engagement's file holds, said here to be an earlier one's. Absent where the reader may not have it.
		*/
		onDownloadPdf?: () => Promise<void>;
	}

	let { earlier, timeZone, onDownloadPdf }: Properties = $props();

	let isDownloading = $state(false);
	let error = $state('');

	async function handleDownloadPdf() {
		error = '';
		isDownloading = true;
		try {
			await onDownloadPdf!();
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : "We couldn't download the signed Contract. Try again.";
		} finally {
			isDownloading = false;
		}
	}

	function voidedBecause(contract: EarlierContract): string {
		if (contract.voidedByErasure) return ' because the Client was erased';
		return contract.voidedBy ? ` by ${contract.voidedBy}` : '';
	}

	function rowsOf(contract: EarlierContract): SummaryListRow[] {
		return [
			{
				label: 'Voided',
				value: `${formatInstantThisYear(contract.voidedAt, timeZone)}${voidedBecause(contract)}`
			},
			...(contract.reason ? [{ label: 'Reason', value: `Asked by ${contract.requestedBy}: ${contract.reason}` }] : [])
		];
	}
</script>

{#if earlier.length > 0}
	<Heading level={3} text={earlier.length === 1 ? 'Earlier Contract' : 'Earlier Contracts'} />
	{#each earlier as contract (contract.id)}
		<div id="contract-{contract.id}">
			<SummaryList rows={rowsOf(contract)} />
		</div>
	{/each}
	{#if onDownloadPdf}
		<p role="status">{PREVIOUS_CONTRACT_PDF_NOTICE}</p>
		<div>
			<Button
				label="Download signed PDF"
				icon="file-text"
				variant="secondary"
				onClick={handleDownloadPdf}
				loading={isDownloading}
			/>
		</div>
		{#if error}
			<p role="alert">{error}</p>
		{/if}
	{/if}
{/if}
