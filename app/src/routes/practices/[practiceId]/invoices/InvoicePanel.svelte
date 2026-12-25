<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { contactFacts } from '#lib/contactFacts.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { kindLabel } from '#lib/engagementRequest.js';
	import {
		formatAmount,
		invoiceRefundedLine,
		invoiceRefundFacts,
		invoiceSentWords,
		invoiceStampFacts,
		invoiceRowStatusLabel,
		invoiceStatusLabel,
		invoiceStatusVariant,
		overdueWords,
		paymentMethodLabels,
		paymentRecordedMessage,
		recordPayment,
		type InvoiceGroup,
		type PracticeInvoice,
		type RecordPaymentInput
	} from '#lib/invoice.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import RecordPaymentForm from '#lib/components/organisms/RecordPaymentForm.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';

	let {
		invoice,
		group,
		timeZone,
		canRecord,
		avatarId,
		recorded = '',
		onRecorded
	}: {
		invoice: PracticeInvoice;
		group: InvoiceGroup;
		timeZone: string;
		/**
		 * An Owner or an Admin may record a payment made outside DoulaCloud
		 * (ADR-0008's Contract-money write row).
		 */
		canRecord: boolean;
		/**
		 * The id that colors the Avatar; left out, the circle is neutral.
		 */
		avatarId?: string;
		/**
		 * What the last recorded payment said, kept after the Invoice moves to Paid.
		 */
		recorded?: string;
		onRecorded: (message: string) => Promise<void>;
	} = $props();

	let isRecording = $state(false);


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
		return [sent, ...paid, ...due, ...invoiceStampFacts(invoice, timeZone), ...invoiceRefundFacts(invoice, timeZone), rail];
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
		await onRecorded(paymentRecordedMessage(invoice.amountCents, input.method, input.paidOn));
	}
</script>

<stack-l space="var(--space-group)">
	<header class="who">
		<Avatar size="xl" personId={avatarId} />
		<div class="name">
			<cluster-l space="var(--space-related)" align="center">
				<Heading level={2} variant="section" text={invoice.clientName} />
				{#if badge}<Badge label={badge.label} variant={badge.variant} icon={badge.variant === 'error' ? 'receipt' : undefined} />{/if}
			</cluster-l>
			<p class="care">{kindLabel(invoice.engagementKind)}</p>
		</div>
	</header>

	{#if recorded}
		<Notice variant="status" message={recorded} />
	{/if}

	{#if reach.length > 0}<RecordFacts facts={reach} isPacked />{/if}
	<RecordFacts {facts} isPacked />

	<cluster-l space="var(--space-related)">
		{#if canRecordNow}
			<Button label="Record payment" onClick={() => (isRecording = true)} />
		{/if}
		<Link href={recordHref} label="Open record" variant="outline" />
	</cluster-l>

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
		.who {
			display: flex;
			align-items: center;
			gap: var(--space-4);
			min-inline-size: 0;
		}

		.name {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.care {
			margin: 0;
			color: var(--color-on-surface-muted);
		}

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
