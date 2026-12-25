<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { NEW_INVOICE_HASH } from '#lib/invoice.js';
	import { isOwner, isOwnerOrAdmin } from '#lib/roles.js';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import InvoiceSection from '#lib/components/organisms/InvoiceSection.svelte';
	import OutOfDateNotice from './OutOfDateNotice.svelte';
	import type { Properties } from './InvoicesPane.types.js';

	let {
		section,
		session,
		reference,
		clientName,
		notEmailed,
		clientsCanPay,
		engagementKind,
		engagementDueDate,
		createRefusal,
		loadFailure
	}: Properties = $props();

	// An Invoices list row links here with `#invoice-<id>` (#2240).
	const landOnInvoiceId = $derived(/^#invoice-(.+)$/.exec(page.url.hash)?.[1]);
	const stateLine = $derived(section.contractorStateLine);
</script>

<!--
	The section stands before there is a Contract (#2146), so the reader
	learns where money will appear and what it waits for.
-->
{#if !section.isContractRead}
	<Skeleton label="Loading the Invoices" />
{:else if section.signedContractStatus}
	{#if section.error}
		{@render loadFailure('the Invoices', () => section.reload())}
	{/if}
	<OutOfDateNotice what="Invoices" isOutOfDate={section.isOutOfDate} onRetry={() => section.reload()} />
	{#if section.billingModeError}
		<Notice variant="error" message={section.billingModeError} />
	{/if}
	{#if section.paymentTermsError}
		<Notice variant="error" message={section.paymentTermsError} />
	{/if}

	{#if stateLine}
		<p class="state-line" class:overdue={stateLine.isOverdue}>
			{#if stateLine.isOverdue}<Icon name="warning-circle" size={16} />{/if}
			{stateLine.text}
		</p>
	{/if}
	{#if section.isReady}
		<stack-l class="frame invoices-table">
			<InvoiceSection
				invoices={section.invoices}
				isOutOfDate={section.isOutOfDate}
				contractStatus={section.signedContractStatus}
				{clientName}
				{notEmailed}
				billingMode={section.billingMode}
				{clientsCanPay}
				{createRefusal}
				isOwner={isOwner(session)}
				isOwnerOrAdmin={isOwnerOrAdmin(session)}
				canReadInvoiceMoney={section.canReadMoney}
				contractorInvoices={section.contractorInvoices}
				billing={section.billing}
				owed={section.owed}
				hasUnbilled={section.hasUnbilled}
				practiceTimezone={session.timezone}
				paymentTermsDays={section.paymentTermsDays}
				{engagementKind}
				{engagementDueDate}
				paymentsSettingsHref={resolve('/practices/[practiceId]/settings/payments', { practiceId: reference.practiceId })}
				paymentScheduleHref={resolve('/practices/[practiceId]/engagements/[engagementId]/payment-schedule', reference)}
				{landOnInvoiceId}
				isRaising={page.url.hash === NEW_INVOICE_HASH}
				isSoldByTheHour={section.isSoldByTheHour}
				onCreate={(billingMode, due, amountCents, hours) => section.create(billingMode, due, amountCents, undefined, hours)}
				onLoadHours={section.loadHours}
				medicaidBlock={section.medicaidBlock}
				onCreateNotCovered={(service) => section.create(undefined, undefined, undefined, service)}
				onRecordPayment={section.recordPayment}
				onRemind={section.remind}
				onReversePayment={section.reversePayment}
				onRefundPayment={section.refundPayment}
				onVoidInvoice={section.voidInvoice}
				onWriteOffInvoice={section.writeOffInvoice}
			/>
		</stack-l>
	{:else if !section.paymentTermsError && !section.error}
		<Skeleton label="Loading the Invoices" />
	{/if}
{:else}
	<Text text="Invoices start once {clientName} signs the Contract." />
{/if}

<style>
	@layer components {
		/* Red is for overdue (DESIGN.md's One Meaning Per Hue). */
		.state-line {
			margin: 0;
			max-inline-size: var(--measure);
			font-size: var(--text-body-size);
			line-height: var(--text-body-leading);
		}

		.state-line.overdue {
			color: var(--color-error);
		}

		.state-line > :global(svg) {
			vertical-align: text-bottom;
			margin-inline-end: var(--space-1);
		}

		.invoices-table {
			/* tokens:ignore -- the figures strip and the Invoice cards end at one edge, the width a contractor's table needs. */
			max-inline-size: 45.5rem;
		}

		.invoices-table > :global(*:not(.frame, .column, .strip, dialog)) {
			max-inline-size: var(--measure);
		}
	}
</style>
