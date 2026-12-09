<script lang="ts">
	/**
	 * An Engagement's Doula fees (#2271): each contractor's accepted fee,
	 * whether the Practice has recorded paying it, and the two acts an
	 * Owner or Admin takes on one: Mark fee paid, and Remove payment for a
	 * record made by mistake. A record only. The money moves outside
	 * DoulaCloud (#391, ADR-0007).
	 *
	 * An ended Attachment is listed too: a Practice usually pays after the
	 * birth, by when the Doula is no longer on the Engagement.
	 *
	 * The two forms are the ones a Client's Payment uses (RecordPaymentForm,
	 * ReversePaymentForm). onRecord and onRemove own the API calls.
	 */
	import { formatAmount, type RecordPaymentInput } from '#lib/invoice.js';
	import { feePaidLine, type DoulaFee } from '#lib/doulaFee.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import { proto } from '#lib/prototype3026.svelte.js';
	import { formatCalendarDayThisYear } from '#lib/dates.js';
	import { paymentMethodLabels } from '#lib/invoice.js';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import DataTable, { type DataTableView } from '#lib/components/organisms/DataTable.svelte';
	import RecordPaymentForm from '#lib/components/organisms/RecordPaymentForm.svelte';
	import ReversePaymentForm from '#lib/components/organisms/ReversePaymentForm.svelte';

	let {
		fees,
		practiceTimezone,
		onRecord,
		onRemove
	}: {
		fees: DoulaFee[];
		/**
		The Practice's own IANA zone (ADR-0036), for the date paid.
		*/
		practiceTimezone: string;
		onRecord: (attachmentId: string, input: RecordPaymentInput) => Promise<void>;
		onRemove: (attachmentId: string, paymentId: string, reason: string) => Promise<void>;
	} = $props();

	type OpenForm = { kind: 'record'; attachmentId: string } | { kind: 'remove'; attachmentId: string; paymentId: string };
	let openForm = $state<OpenForm | undefined>();
	// What the last act wrote; it takes focus, since the form is gone.
	let status = $state('');

	const openFee = $derived(fees.find((fee) => fee.attachmentId === openForm?.attachmentId));

	function open(form: OpenForm) {
		status = '';
		openForm = form;
	}

	function close() {
		openForm = undefined;
	}

	async function record(fee: DoulaFee, input: RecordPaymentInput) {
		await onRecord(fee.attachmentId, input);
		close();
		status = `Recorded: ${fee.doulaName} paid ${feePaidLine({ amountCents: fee.amountCents, ...input })}.`;
	}

	async function remove(fee: DoulaFee, paymentId: string, reason: string) {
		await onRemove(fee.attachmentId, paymentId, reason);
		close();
		status = `Payment to ${fee.doulaName} removed.`;
	}

	// #2755: how many of the fees the Practice has recorded paying.
	const feeStateLine = $derived.by(() => {
		const paid = fees.filter((fee) => fee.paid).length;
		if (paid === 0) return 'Nothing paid yet.';
		if (paid === fees.length) return 'All paid.';
		return `${paid} of ${fees.length} paid.`;
	});

	function rowId(fee: DoulaFee, view: DataTableView): string {
		return `doula-fee-${view}-${fee.attachmentId}`;
	}

	const allColumns = [
		{ label: 'Doula', accessor: (fee: DoulaFee) => fee.doulaName },
		{ label: 'Fee', accessor: (fee: DoulaFee) => formatAmount(fee.amountCents), numeric: true },
		{
			label: 'On this birth',
			accessor: (fee: DoulaFee) =>
				fee.endedOn
					? `${formatCalendarDay(fee.acceptedOn)} to ${formatCalendarDay(fee.endedOn)}`
					: `Since ${formatCalendarDay(fee.acceptedOn)}`
		},
		{ label: 'Paid', accessor: (fee: DoulaFee) => (fee.paid ? feePaidLine(fee.paid) : 'Not recorded yet'), wraps: true },
		{ label: 'Recorded by', accessor: (fee: DoulaFee) => fee.paid?.recordedBy ?? '' },
		{ label: 'Note', accessor: (fee: DoulaFee) => fee.paid?.note ?? '', variant: 'muted' as const, wraps: true }
	];
	// A Note column with nothing in it squeezes its own header to one
	// letter a line, so it is drawn only when some record carries a note.
	const columns = $derived(fees.some((fee) => fee.paid?.note) ? allColumns : allColumns.slice(0, -1));
</script>

{#snippet feeActions(fee: DoulaFee, view: DataTableView)}
	{@const nameId = `doula-fee-name-${view}-${fee.attachmentId}`}
	<span class="visually-hidden" id={nameId}>{fee.doulaName}, {formatAmount(fee.amountCents)}</span>
	{#if fee.paid}
		{@const paymentId = fee.paid.id}
		<Button
			label="Remove payment"
			variant="secondary"
			size="sm"
			describedBy={nameId}
			onClick={() => open({ kind: 'remove', attachmentId: fee.attachmentId, paymentId })}
		/>
	{:else}
		<Button
			label="Mark fee paid"
			variant="secondary"
			size="sm"
			describedBy={nameId}
			onClick={() => open({ kind: 'record', attachmentId: fee.attachmentId })}
		/>
	{/if}
{/snippet}

{#if status}
	<Notice variant="status" message={status} isFocusedOnAppear />
{/if}

{#snippet feeForms()}
{#if openForm && openFee}
	{@const fee = openFee}
	{@const form = openForm}
	{#key form}
		{#if form.kind === 'record'}
			<RecordPaymentForm
				label="Record a fee paid"
				heading="Record paying {fee.doulaName} {formatAmount(fee.amountCents)}"
				amountCents={fee.amountCents}
				dateLabel="Date paid"
				dateMissingMessage="Enter the date the fee was paid"
				{practiceTimezone}
				onConfirm={(input) => record(fee, input)}
				onCancel={close}
			/>
		{:else}
			<ReversePaymentForm
				label="Remove this fee payment"
				heading="Remove the {formatAmount(fee.amountCents)} paid to {fee.doulaName}"
				amountCents={fee.amountCents}
				reasonMissingMessage="Enter a reason for removing this payment"
				confirmLabel="Confirm and remove"
				onConfirm={(reason) => remove(fee, form.paymentId, reason)}
				onCancel={close}
			/>
		{/if}
	{/key}
{/if}
{/snippet}

{#if proto.fees === 'band'}
	<div class="fees frame">
		<p>{fees.length > 0 ? feeStateLine : 'No Doula on this work has an agreed fee.'}</p>
		<ul class="cards">
			{#each fees as fee (fee.attachmentId)}
				<li class="card" class:paid={fee.paid}>
					<p class="band">
						<Icon name={fee.paid ? 'check' : 'clock-counter-clockwise'} size={20} />
						<strong>{fee.paid ? 'Paid' : 'Not paid yet'}</strong>
						{#if fee.paid}<span>{formatCalendarDayThisYear(fee.paid.paidOn, practiceTimezone)}</span>{/if}
					</p>
					<div class="body">
						<strong class="big">{fee.doulaName}</strong>
						<p class="pair">
							<span class="huge">{formatAmount(fee.amountCents)}</span>
							<span class="quiet">{fee.endedOn ? `on this work ${formatCalendarDayThisYear(fee.acceptedOn, practiceTimezone)} to ${formatCalendarDayThisYear(fee.endedOn, practiceTimezone)}` : `on this work since ${formatCalendarDayThisYear(fee.acceptedOn, practiceTimezone)}`}</span>
						</p>
						{#if fee.paid}
							<ul class="facts">
								{#if fee.paid.method !== 'other'}<li><Icon name="hand-coins" size={20} /><span>{paymentMethodLabels[fee.paid.method]}</span></li>{/if}
								{#if fee.paid.note}<li><Icon name="file-text" size={20} /><span>{fee.paid.note}</span></li>{/if}
								<li><Icon name="user-check" size={20} /><span>Recorded by <b>{fee.paid.recordedBy}</b></span></li>
							</ul>
						{/if}
						<div class="foot">{@render feeActions(fee, 'record')}</div>
					</div>
				</li>
			{/each}
		</ul>
	</div>
	<Dialog bind:open={() => openForm !== undefined && openFee !== undefined, (isShown) => { if (!isShown) close(); }} label={openForm?.kind === 'remove' ? 'Remove this fee payment' : 'Record a fee paid'}>
		<div class="in-dialog">{@render feeForms()}</div>
	</Dialog>
{:else}
{#if fees.length > 0}
	<!-- #2755: the section's first line. -->
	<Text text={feeStateLine} />
{/if}
<DataTable
	{columns}
	rows={fees}
	{rowId}
	rowActions={{ label: 'Actions', content: feeActions }}
	emptyMessage="No Doula on this work has an agreed fee."
/>

{@render feeForms()}
{/if}

<style>
	.fees {
		display: grid;
		gap: var(--space-4);
	}

	p,
	ul {
		margin: 0;
	}

	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(21rem, 100%), 1fr));
		gap: var(--space-4);
		align-items: start;
		padding: 0;
		list-style: none;
	}

	.card {
		overflow: hidden;
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
		--hue: var(--color-info);
	}

	.card.paid {
		--hue: var(--color-status);
	}

	.band {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		padding: var(--space-2) var(--space-4);
		color: color-mix(in oklab, var(--hue) 78%, var(--color-on-surface));
		background-color: color-mix(in oklab, var(--hue) 20%, var(--color-surface-bright));
	}

	.body {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
	}

	.big {
		font-size: var(--text-subheading-size);
		font-weight: 600;
		line-height: 1.2;
	}

	.huge {
		font-size: var(--text-heading-size);
		font-weight: 600;
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
	}

	.pair {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		align-items: baseline;
	}

	.quiet,
	.facts,
	summary {
		color: var(--color-on-surface-variant);
	}

	.facts {
		display: grid;
		gap: var(--space-1);
		padding: 0;
		list-style: none;
	}

	.facts li,
	summary {
		display: flex;
		gap: var(--space-2);
		align-items: center;
	}

	.facts b {
		font-weight: 500;
		color: var(--color-on-surface);
	}

	summary {
		cursor: pointer;
	}

	details p {
		margin-block-start: var(--space-2);
	}

	.foot {
		padding-block-start: var(--space-3);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.in-dialog {
		inline-size: min(40rem, 100%);
	}
</style>
