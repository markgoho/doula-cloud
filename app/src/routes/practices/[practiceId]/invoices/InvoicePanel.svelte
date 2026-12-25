<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { contactFacts } from '#lib/contactFacts.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { kindLabel } from '#lib/engagementRequest.js';
	import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
	import {
		formatAmount,
		invoiceRefundedLine,
		invoiceRefundFacts,
		invoiceSentWords,
		invoiceReminderFacts,
		invoiceStampFacts,
		invoiceRowStatusLabel,
		invoiceStatusLabel,
		invoiceStatusVariant,
		overdueWords,
		paymentMethodLabels,
		paymentRecordedMessage,
		recordPayment,
		remindInvoice,
		reminderOnItsWayMessage,
		type InvoiceGroup,
		type PracticeInvoice,
		type RecordPaymentInput
	} from '#lib/invoice.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import RecordPaymentForm from '#lib/components/organisms/RecordPaymentForm.svelte';
	import PanelHeader from '#lib/components/molecules/PanelHeader.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';

	let {
		invoice,
		group,
		timeZone,
		canRecord,
		avatarId,
		acted = '',
		onActed
	}: {
		invoice: PracticeInvoice;
		group: InvoiceGroup;
		timeZone: string;
		/**
		 * An Owner or an Admin may record a payment made outside DoulaCloud
		 * (ADR-0008's Contract-money write row) and remind the Client (#3299).
		 */
		canRecord: boolean;
		/**
		 * The id that colors the Avatar; left out, the circle is neutral.
		 */
		avatarId?: string;
		/**
		 * What the last recorded payment or reminder said, kept after the Invoice moves to Paid.
		 */
		acted?: string;
		onActed: (message: string) => Promise<void>;
	} = $props();

	let isRecording = $state(false);
	let isReminding = $state(false);
	let remindError = $state('');


	const isOpen = $derived(invoice.status === 'open');
	const canRecordNow = $derived(canRecord && isOpen && !invoice.paymentProcessing);

	const badge = $derived.by((): { label: string; variant: ReturnType<typeof invoiceStatusVariant> } | undefined => {
		if (invoice.paymentProcessing) return { label: invoiceRowStatusLabel(invoice), variant: 'accent' };
		if (group === 'overdue') return { label: overdueWords(invoice.daysOverdue), variant: 'error' };
		if (group === 'closed') return { label: invoiceStatusLabel(invoice.status), variant: invoiceStatusVariant(invoice.status) };
		return undefined;
	});

	const paidWith = $derived.by(() => {
		if (invoice.activePaymentKind === 'stripe') return 'card';
		return invoice.activePaymentMethod ? paymentMethodLabels[invoice.activePaymentMethod].toLowerCase() : '';
	});

	const facts = $derived.by((): RecordFact[] => {
		const sent: RecordFact = {
			label: 'Sent',
			icon: 'file-text',
			value: invoiceSentWords(invoice, timeZone),
			datetime: invoice.raisedOn
		};
		const rail: RecordFact = {
			label: 'How paid',
			icon: invoice.billingMode === 'by_hand' ? 'hand-coins' : 'credit-card',
			value: invoice.billingMode === 'by_hand' ? 'By hand' : 'Stripe'
		};
		const paid: RecordFact[] = invoice.paidOn
			? [
					{
						label: 'Paid',
						icon: 'check-circle',
						value: `Paid ${formatCalendarDayNear(invoice.paidOn, timeZone)}${paidWith ? `, ${paidWith}` : ''}`,
						datetime: invoice.paidOn
					}
				]
			: [];
		const due: RecordFact[] = isOpen
			? [
					{
						label: 'Payment due',
						icon: 'calendar-blank',
						value: `Due ${formatCalendarDayNear(invoice.dueOn, timeZone)}`,
						datetime: invoice.dueOn,
						tone: group === 'overdue' ? 'overdue' : undefined
					}
				]
			: [];
		return [sent, ...paid, ...due, ...invoiceStampFacts(invoice, timeZone), ...invoiceReminderFacts(invoice, timeZone, canRecord), ...invoiceRefundFacts(invoice, timeZone), rail];
	});

	const reach = $derived(contactFacts({ email: invoice.clientEmail, phone: invoice.clientPhone }));

	const recordHref = $derived(
		`${resolve('/practices/[practiceId]/engagements/[engagementId]', {
			practiceId: page.params.practiceId!,
			engagementId: invoice.engagementId
		})}#invoice-${invoice.id}`
	);

	const refunded = $derived(invoiceRefundedLine(invoice));
	const totalLabel = $derived(invoice.paymentProcessing ? 'Payment on its way' : (group === 'overdue' ? 'Owed' : invoiceStatusLabel(invoice.status)));

	async function confirmPayment(input: RecordPaymentInput) {
		await recordPayment(apiFetchWithSession, page.params.practiceId!, invoice.id, input);
		isRecording = false;
		await onActed(paymentRecordedMessage(invoice.amountCents, input.method, input.paidOn));
	}

	async function remind() {
		isReminding = true;
		remindError = '';
		try {
			await remindInvoice(apiFetchWithSession, page.params.practiceId!, invoice.id);
			await onActed(reminderOnItsWayMessage(invoice.clientName));
		} catch (error_) {
			remindError = error_ instanceof TypeError ? CONNECTION_PROBLEM : (error_ as Error).message;
		} finally {
			isReminding = false;
		}
	}
</script>

<stack-l space="var(--space-group)">
	<PanelHeader
		name={invoice.clientName}
		line={kindLabel(invoice.engagementKind)}
		badge={badge && { ...badge, icon: badge.variant === 'error' ? 'receipt' : undefined }}
	>
		{#snippet lead()}
			<Avatar size="lg" personId={avatarId} />
		{/snippet}
	</PanelHeader>

	{#if acted}
		<Notice variant="status" message={acted} />
	{/if}

	{#if reach.length > 0}<RecordFacts facts={reach} isPacked />{/if}
	<RecordFacts {facts} isPacked />

	<cluster-l space="var(--space-related)">
		{#if canRecordNow}
			<Button label="Record payment" onClick={() => (isRecording = true)} />
			{#if invoice.canRemind}
				<Button label="Send a reminder" variant="secondary" loading={isReminding} onClick={remind} />
			{/if}
		{/if}
		<Link href={recordHref} label="Open record" variant="outline" />
	</cluster-l>
	{#if remindError}<Notice variant="error" message={remindError} />{/if}

	<article class="document" aria-label="Invoice {invoice.reference}">
		<header>
			<Heading level={3} variant="card" text="Invoice {invoice.reference}" />
			<time datetime={invoice.raisedOn}>{formatCalendarDayNear(invoice.raisedOn, timeZone)}</time>
		</header>
		<p class="client">{invoice.clientName}</p>
		<dl>
			<div class="line">
				<dt>{kindLabel(invoice.engagementKind)} care</dt>
				<dd>{formatAmount(invoice.amountCents)}</dd>
			</div>
			{#if refunded}
				<div class="line">
					<dt>Refunded</dt>
					<dd>{formatAmount(invoice.refundedCents ?? 0)}</dd>
				</div>
			{/if}
			<div class="line total">
				<dt>{totalLabel}</dt>
				<dd>{formatAmount(invoice.amountCents)}</dd>
			</div>
		</dl>
	</article>
</stack-l>

<Drawer
	bind:open={() => isRecording, (value) => (isRecording = value)}
	heading="Record payment"
	description="{invoice.clientName}, {formatAmount(invoice.amountCents)}"
	initialFocus="first-field"
>
	{#if isRecording}
		<RecordPaymentForm
			keeps="record-payment:{invoice.id}"
			label="Record payment"
			amountCents={invoice.amountCents}
			dateLabel="Date received"
			dateMissingMessage="Enter the date the payment was received"
			practiceTimezone={timeZone}
			onConfirm={confirmPayment}
			onCancel={() => (isRecording = false)}
		/>
	{/if}
</Drawer>

<style>
	@layer components {
		.document {
			max-inline-size: var(--measure);
			padding: var(--space-5);
			border: var(--border-thin) solid var(--color-outline-variant);
			border-radius: var(--radius-field);
			background-color: var(--color-surface-bright);
		}

		.document > header {
			display: grid;
			gap: var(--space-1);
		}

		.client {
			margin: 0;
			color: var(--color-on-surface-muted);
			overflow-wrap: anywhere;
		}

		dl {
			margin: var(--space-5) 0 0;
		}

		.line {
			display: grid;
			gap: var(--space-1);
			padding-block: var(--space-3);
		}

		dt {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		dd {
			margin: 0;
			font-variant-numeric: tabular-nums;
			white-space: nowrap;
		}

		.total {
			margin-block-start: var(--space-2);
			border-block-start: var(--border-active) solid var(--color-on-surface);
			font-size: var(--text-heading-size);
			font-weight: var(--font-weight-semibold);
		}
	}
</style>
