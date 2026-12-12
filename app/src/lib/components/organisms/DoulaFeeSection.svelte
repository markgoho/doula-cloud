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
	 * Each fee is read on its own, so it is a StatusCard, not a table row
	 * (#3037), unpaid ones first. The two acts open in a Dialog, since the
	 * pane holds other things (DESIGN.md), and use the forms a Client's
	 * Payment uses (RecordPaymentForm, ReversePaymentForm). onRecord and
	 * onRemove own the API calls.
	 */
	import { tick } from 'svelte';
	import { formatAmount, paymentMethodLabels, type RecordPaymentInput } from '#lib/invoice.js';
	import { feePaidLine, type DoulaFee } from '#lib/doulaFee.js';
	import { formatCalendarDayThisYear } from '#lib/dates.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import RecordPaymentForm from '#lib/components/organisms/RecordPaymentForm.svelte';
	import ReversePaymentForm from '#lib/components/organisms/ReversePaymentForm.svelte';

	let {
		fees,
		doulasWithoutFee = [],
		practiceTimezone,
		onRecord,
		onRemove
	}: {
		fees: DoulaFee[];
		/**
		The names of the Doulas on the work who hold no fee. A fee is the one a contractor accepted on an Offer (GLOSSARY.md, Fee Payment), so a Doula who was put on the work has no card, and the pane says why.
		*/
		doulasWithoutFee?: string[];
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
		await tick();
		status = `Recorded: ${fee.doulaName} paid ${feePaidLine({ amountCents: fee.amountCents, ...input })}.`;
	}

	async function remove(fee: DoulaFee, paymentId: string, reason: string) {
		await onRemove(fee.attachmentId, paymentId, reason);
		close();
		await tick();
		status = `Payment to ${fee.doulaName} removed.`;
	}

	// #2755: how many of the fees the Practice has recorded paying.
	const feeStateLine = $derived.by(() => {
		if (fees.length === 0) return 'No Doula on this work has an agreed fee.';
		const paid = fees.filter((fee) => fee.paid).length;
		if (paid === 0) return 'Nothing paid yet.';
		if (paid === fees.length) return 'All paid.';
		return `${paid} of ${fees.length} paid.`;
	});

	const noFeeNames = $derived(new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(doulasWithoutFee));

	const unpaidFirst =$derived(fees.toSorted((a, b) => Number(Boolean(a.paid)) - Number(Boolean(b.paid))));

	const day = (value: string) => formatCalendarDayThisYear(value, practiceTimezone);

	const span = (fee: DoulaFee) =>
		fee.endedOn ? `${day(fee.acceptedOn)} to ${day(fee.endedOn)}` : `on this work since ${day(fee.acceptedOn)}`;
</script>

{#if status}
	<Notice variant="status" message={status} isFocusedOnAppear />
{/if}

<stack-l space="var(--space-4)">
	<Text text={feeStateLine} />

	{#if fees.length > 0}
		<StatusCardList>
			{#each unpaidFirst as fee (fee.attachmentId)}
				{@const paid = fee.paid}
				{#snippet act()}
					{#if paid}
						<Button
							label="Remove payment to {fee.doulaName}"
							variant="secondary"
							size="sm"
							onClick={() => open({ kind: 'remove', attachmentId: fee.attachmentId, paymentId: paid.id })}
						/>
					{:else}
						<Button
							label="Mark fee paid to {fee.doulaName}"
							variant="secondary"
							size="sm"
							onClick={() => open({ kind: 'record', attachmentId: fee.attachmentId })}
						/>
					{/if}
				{/snippet}
				<StatusCard
					hue={paid ? 'success' : 'info'}
					icon={paid ? 'check' : 'clock-counter-clockwise'}
					status={paid ? 'Paid' : 'Not paid yet'}
					day={paid ? day(paid.paidOn) : undefined}
					title={fee.doulaName}
					figure={formatAmount(fee.amountCents)}
					figureNote={span(fee)}
					foot={act}
				>
					{#if paid}
						<ul class="facts">
							{#if paid.method !== 'other'}
								<li><Icon name="hand-coins" size={20} /><span>{paymentMethodLabels[paid.method]}</span></li>
							{/if}
							{#if paid.note}
								<li><Icon name="file-text" size={20} /><span>{paid.note}</span></li>
							{/if}
							<li><Icon name="user-check" size={20} /><span>Recorded by {paid.recordedBy}</span></li>
						</ul>
					{/if}
				</StatusCard>
			{/each}
		</StatusCardList>
		{#if doulasWithoutFee.length > 0}
			<Text
				text="Only a fee agreed on an Offer is listed here. {noFeeNames} {doulasWithoutFee.length === 1 ? 'has' : 'have'} no agreed fee on this work."
				tone="variant"
			/>
		{/if}
	{/if}
</stack-l>

<Dialog
	bind:open={() => openForm !== undefined && openFee !== undefined, close}
	label={openForm?.kind === 'remove' ? 'Remove this fee payment' : 'Record a fee paid'}
	isWide
>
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
</Dialog>

<style>
	@layer components {
		.facts {
			display: grid;
			gap: var(--space-1);
			margin: 0;
			padding: 0;
			color: var(--color-on-surface-variant);
			list-style: none;
		}

		.facts li {
			display: flex;
			gap: var(--space-2);
			align-items: center;
		}
	}
</style>
