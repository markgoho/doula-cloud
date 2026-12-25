<script lang="ts">
	import { moreHoursWords, type AddedHours } from '#lib/addedHours.js';
	import { BlobDownload } from '#lib/blobDownload.js';
	import { formatInstantThisYear } from '#lib/dates.js';
	import { formatAmount } from '#lib/invoice.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import StatusCard from './StatusCard.svelte';
	import StatusCardList from './StatusCardList.svelte';

	/*
	 * Hours the Client agreed to after the Contract was signed (#4284), each
	 * with its own signed PDF. Staff and the Client read the same cards.
	 */
	interface Properties {
		hours: readonly AddedHours[];
		timeZone: string;
		/**
		Left out for a reader who may not read the signed PDF.
		*/
		fetchPdf?: (addedHoursId: string) => Promise<Blob>;
	}

	let { hours, timeZone, fetchPdf }: Properties = $props();

	const pdf = new BlobDownload();
	let pressedId = $state<string>();

	async function download(id: string) {
		pressedId = id;
		await pdf.start(() => fetchPdf!(id), 'added-hours.pdf', "We couldn't download the signed hours. Try again.");
	}
</script>

<StatusCardList>
	{#each hours as added (added.id)}
		{#snippet foot()}
			<stack-l space="var(--space-3)">
				<Button
					label="Download (PDF)"
					ariaLabel="Download (PDF), {moreHoursWords(added)}"
					icon="file-text"
					variant="secondary"
					onClick={() => download(added.id)}
					loading={pdf.isBusy && pressedId === added.id}
				/>
				{#if pdf.error && pressedId === added.id}
					<Notice variant="error" message={pdf.error} />
				{/if}
			</stack-l>
		{/snippet}
		<StatusCard
			hue="success"
			icon="signature"
			status="Agreed"
			day={formatInstantThisYear(added.agreed!.at, timeZone)}
			title={moreHoursWords(added)}
			figure={added.amountCents === undefined ? undefined : formatAmount(added.amountCents)}
			foot={fetchPdf ? foot : undefined}
		>
			<span>Signed as {added.agreed!.by}</span>
		</StatusCard>
	{/each}
</StatusCardList>
