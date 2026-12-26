<script lang="ts">
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { BlobDownload } from '#lib/blobDownload.js';
	import { formatMoney } from '#lib/money.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import { connectionOr } from '#lib/formErrors.js';
	import OutOfDateNotice from './OutOfDateNotice.svelte';
	import {
		VOID_REASON_LIMIT,
		downloadSuperbillPdf,
		loadSuperbills,
		startSuperbill,
		voidReasonFault,
		voidSuperbill,
		type SuperbillList,
		type SuperbillStatus,
		type SuperbillSummary
	} from './superbills/superbill.js';

	interface Properties {
		practiceId: string;
		engagementId: string;
		read?: PageRead<SuperbillList>;
		onVoided?: () => void | Promise<void>;
	}

	let { practiceId, engagementId, read = new PageRead<SuperbillList>(), onVoided }: Properties = $props();

	const list = $derived(read.value);
	let isStarting = $state(false);
	let error = $state('');

	const STATUS_WORDS: Record<SuperbillStatus, string> = { draft: 'Draft', issued: 'Issued', voided: 'Voided' };
	const STATUS_VARIANTS: Record<SuperbillStatus, 'neutral' | 'success'> = { draft: 'neutral', issued: 'success', voided: 'neutral' };

	const failure = (cause: unknown) => connectionOr(cause, "We couldn't load the Superbills.");
	const readAgain = async () => void (await read.refresh(() => loadSuperbills(practiceId, engagementId), failure));
	onMount(() => read.load(() => loadSuperbills(practiceId, engagementId), failure));

	const prepareHref = (superbillId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]', { practiceId, engagementId, superbillId });

	const pdf = new BlobDownload();

	const download = (item: SuperbillSummary) =>
		pdf.start(
			() => downloadSuperbillPdf(practiceId, engagementId, item.superbillId),
			`superbill-${item.reference}.pdf`,
			"We couldn't download the Superbill. Try again."
		);

	let voidingId = $state('');
	let voidError = $state('');
	const superbillVoided = actStatus();
	let refocusedId = $state('');

	function openVoiding(item: SuperbillSummary) {
		voidingId = item.superbillId;
		voidError = '';
		superbillVoided.clear();
		refocusedId = '';
	}

	function cancelVoiding() {
		refocusedId = voidingId;
		voidingId = '';
		voidError = '';
	}

	async function voidIt(item: SuperbillSummary, reason: string) {
		voidError = voidReasonFault(reason) ?? '';
		if (voidError) return;
		const refusal = await voidSuperbill(practiceId, engagementId, item.superbillId, reason);
		if (refusal) {
			voidError = refusal;
			return;
		}
		voidingId = '';
		superbillVoided.say(`${item.reference ?? 'The Superbill'} is voided. Start a Superbill to issue a corrected one.`);
		void onVoided?.();
		// The void stands whether or not the list can be read again, so the row says it at once.
		read.set({
			...list!,
			items: list!.items.map((row) => (row.superbillId === item.superbillId ? { ...row, status: 'voided', voidReason: reason } : row))
		});
		await readAgain();
	}

	async function start() {
		if (isStarting) return;
		isStarting = true;
		error = '';
		try {
			const started = await startSuperbill(practiceId, engagementId);
			if ('refusal' in started) {
				error = started.refusal;
				return;
			}
			await goto(prepareHref(started.superbillId));
		} finally {
			isStarting = false;
		}
	}
</script>

<stack-l space="var(--space-3)">
	{#if read.state.status === 'loading'}
		<Skeleton label="Loading the Superbills" />
	{:else if read.state.status === 'failed'}
		<ReadFailure message={read.state.message} variant="secondary" onRetry={readAgain} />
	{:else if list}
		<Text text="A receipt the Client can send to an insurer to ask for money back" tone="muted" />
		<OutOfDateNotice
			what="Superbills"
			isOutOfDate={read.refreshError !== ''}
			onRetry={readAgain}
		/>
		{#if list.outOfDate && !read.refreshError}
			<Notice
				variant="info"
				message="A Refund or a reversed Payment left {formatMoney(list.amountPaidCents, 'usd')} paid, below the {formatMoney(list.issuedChargesCents, 'usd')} these Superbills charge. The Client can't download them. Void each one, then issue a Superbill within {formatMoney(list.amountPaidCents, 'usd')}."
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
										focusOnAppearing={refocusedId === item.superbillId}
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
		{#if superbillVoided.message}
			<Notice variant="status" message={superbillVoided.message} isFocusedOnAppear />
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
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
		}

		.muted {
			color: var(--color-on-surface-variant);
		}
		/* jscpd:ignore-end */
	}
</style>
