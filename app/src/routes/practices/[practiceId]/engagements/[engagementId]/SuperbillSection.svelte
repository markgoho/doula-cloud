<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { apiErrorMessage } from '#lib/apiErrorMessage.js';
	import { BlobDownload, fetchBlob } from '#lib/blobDownload.js';
	import { formatMoney } from '#lib/money.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import {
		VOID_REASON_LIMIT,
		loadSuperbills,
		superbillsPath,
		voidReasonFault,
		type SuperbillList,
		type SuperbillStatus,
		type SuperbillSummary
	} from './superbills/superbill.js';

	interface Properties {
		practiceId: string;
		engagementId: string;
		read?: PageRead<SuperbillList>;
	}

	let { practiceId, engagementId, read = new PageRead<SuperbillList>() }: Properties = $props();

	const list = $derived(read.value);
	let isStarting = $state(false);
	let error = $state('');

	const STATUS_WORDS: Record<SuperbillStatus, string> = { draft: 'Draft', issued: 'Issued', voided: 'Voided' };
	const STATUS_VARIANTS: Record<SuperbillStatus, 'neutral' | 'success'> = { draft: 'neutral', issued: 'success', voided: 'neutral' };

	onMount(() => read.load(() => loadSuperbills(practiceId, engagementId), 'We could not load the Superbills.'));

	const prepareHref = (superbillId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]', { practiceId, engagementId, superbillId });

	const pdf = new BlobDownload();

	const download = (item: SuperbillSummary) =>
		pdf.start(
			() => fetchBlob(apiFetchWithSession, `${superbillsPath(practiceId, engagementId)}/${item.superbillId}/pdf`),
			`superbill-${item.reference}.pdf`,
			'We could not download the Superbill.'
		);

	let voidingId = $state('');
	let voidError = $state('');
	let voidedReference = $state('');
	let isOpenerRefocused = $state(false);

	function openVoiding(item: SuperbillSummary) {
		voidingId = item.superbillId;
		voidError = '';
		voidedReference = '';
		isOpenerRefocused = false;
	}

	function cancelVoiding() {
		voidingId = '';
		voidError = '';
		isOpenerRefocused = true;
	}

	async function voidIt(item: SuperbillSummary, reason: string) {
		voidError = voidReasonFault(reason) ?? '';
		if (voidError) return;
		const response = await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${item.superbillId}/void`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason: reason.trim() })
		});
		if (!response.ok) {
			voidError = await apiErrorMessage(response);
			return;
		}
		voidingId = '';
		voidedReference = item.reference ?? 'The Superbill';
		await read.load(() => loadSuperbills(practiceId, engagementId), 'We could not load the Superbills.');
	}

	async function start() {
		if (isStarting) return;
		isStarting = true;
		error = '';
		try {
			const response = await apiFetchWithSession(superbillsPath(practiceId, engagementId), { method: 'POST' });
			if (!response.ok) {
				error = await apiErrorMessage(response);
				return;
			}
			const draft = (await response.json()) as { superbillId: string };
			await goto(prepareHref(draft.superbillId));
		} finally {
			isStarting = false;
		}
	}
</script>

<stack-l space="var(--space-3)">
	{#if read.state.status === 'loading'}
		<Skeleton label="Loading the Superbills" />
	{:else if read.state.status === 'failed'}
		<Notice variant="error" message={read.state.message} />
	{:else if list}
		{#if list.outOfDate}
			<Notice
				variant="info"
				message="A Refund or a reversed Payment left {formatMoney(list.amountPaidCents, 'usd')} paid, below the {formatMoney(list.issuedChargesCents, 'usd')} these Superbills charge. The Client cannot download them. Void each one, then issue a Superbill within {formatMoney(list.amountPaidCents, 'usd')}."
			/>
		{/if}
		{#if list.items.length === 0}
			<Text text="No Superbill yet." />
		{:else}
			<ul class="superbills">
				{#each list.items as item (item.superbillId)}
					<li>
						<div class="top">
							<span class="what">{item.reference ?? 'Superbill'}</span>
							<Badge label={STATUS_WORDS[item.status]} variant={STATUS_VARIANTS[item.status]} />
							<span class="figure">{formatMoney(item.totalCents, 'usd')}</span>
						</div>
						<span class="muted">{item.lineCount} {item.lineCount === 1 ? 'line' : 'lines'}</span>
						{#if item.status === 'draft'}
							<Link href={prepareHref(item.superbillId)} label="Prepare" />
						{:else if item.status === 'issued'}
							<cluster-l space="var(--space-related)">
								<Button label="Download PDF" variant="secondary" onClick={() => download(item)} loading={pdf.isBusy} />
								{#if voidingId !== item.superbillId}
									<Button
										label="Void {item.reference ?? 'Superbill'}"
										variant="link"
										onClick={() => openVoiding(item)}
										focusOnAppearing={isOpenerRefocused}
									/>
								{/if}
							</cluster-l>
							{#if voidingId === item.superbillId}
								<InPlaceConfirm
									heading="Void {item.reference ?? 'this Superbill'}?"
									consequence="The Client no longer sees it or can download it, and its Visits can go on a corrected Superbill. The record stays here, marked voided."
									confirmLabel="Void {item.reference ?? 'Superbill'}"
									reason={{ label: 'Reason', maxLength: VOID_REASON_LIMIT }}
									onConfirm={(reason) => voidIt(item, reason)}
									onCancel={cancelVoiding}
									error={voidError}
									headingLevel={4}
								/>
							{/if}
						{:else if item.status === 'voided'}
							<span>Voided{item.voidReason ? `: ${item.voidReason}` : ''}</span>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if voidedReference}
			<p role="status">{voidedReference} is voided. Start a Superbill to issue a corrected one.</p>
		{/if}
		{#if error}
			<Notice variant="error" message={error} />
		{/if}
		{#if pdf.error}
			<Notice variant="error" message={pdf.error} />
		{/if}
		<div><Button label="Start a Superbill" variant="secondary" onClick={start} loading={isStarting} /></div>
	{/if}
</stack-l>

<style>
	@layer components {
		/* jscpd:ignore-start -- the tinted list rows the Claims and Superbills sections on the record share: two lists of one shape */
		.superbills {
			display: grid;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.superbills li {
			display: grid;
			gap: var(--space-1);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			background-color: var(--color-surface-container);
			overflow-wrap: anywhere;
		}

		.top {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
		}

		.what {
			font-weight: var(--font-weight-semibold);
		}

		.figure {
			margin-inline-start: auto;
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
		}

		.muted {
			color: var(--color-on-surface-variant);
		}
		/* jscpd:ignore-end */
	}
</style>
