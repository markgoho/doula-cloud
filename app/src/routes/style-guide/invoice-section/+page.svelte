<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isChangingDefaults?: boolean;
	}

	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Invoice section, amount and due day opened', props: { isChangingDefaults: true } }
	];

	export const hasModal = true;
</script>

<script lang="ts">
	import { defined } from '#lib/defined.js';
	import InvoiceSection from '#lib/components/organisms/InvoiceSection.svelte';
	import type { ContractorInvoice, Invoice } from '#lib/invoice.js';
	import type { InvoiceHours } from '#lib/invoiceHours.js';

	/*
	 * The longest realistic value, not a representative one (ADR-0025): an
	 * Invoice shows only an amount and two dates, so the longest realistic
	 * value is a four-figure birth package rather than a single visit.
	 */
	const invoices: Invoice[] = [
		{
			id: 'in_1',
			contractId: 'c_1',
			status: 'paid',
			amountCents: 425_000,
			currency: 'usd',
			createdAt: '2027-09-14T00:00:00Z',
			raisedOn: '2027-09-14',
			paidOn: '2027-09-28',
			dueOn: '2027-10-14',
			reference: 'DC-0014',
			refundedCents: 0,
			refundableCents: 0,
			reversible: false,
			daysOverdue: 0,
			paymentProcessing: false,
			billingMode: 'stripe'
		},
		{
			id: 'in_2',
			contractId: 'c_1',
			status: 'open',
			amountCents: 425_000,
			currency: 'usd',
			createdAt: '2027-11-30T00:00:00Z',
			raisedOn: '2027-11-30',
			dueOn: '2027-12-30',
			reference: 'INV-0002',
			refundedCents: 0,
			refundableCents: 0,
			reversible: false,
			// #2122: past its due day, so the Owner's row reads Overdue, as
			// the contractor's rows below do for theirs.
			daysOverdue: 12,
			paymentProcessing: false,
			billingMode: 'by_hand',
			canRemind: true,
			// #3299: the last reminder, and room for the next.
			reminded: { at: '2027-12-31T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield', delivery: 'not_delivered' }
		}
	];

	/*
	 * #1009: an Owner's view once money has gone back -- a partly refunded
	 * by-hand Invoice, whose row carries the returned figure beside "Paid"
	 * and still offers Refund payment but no longer Reverse payment, beside a
	 * card-paid one that offers Refund payment alone. The widest figure again:
	 * most of a four-figure package returned, to the cent.
	 */
	const refundedInvoices: Invoice[] = [
		{
			...defined(invoices[0]),
			id: 'in_3',
			reference: 'INV-0003',
			billingMode: 'by_hand',
			activePaymentId: 'pay_3',
			activePaymentKind: 'manual',
			// #2241: the widest method, and a note as a recorder types one.
			activePaymentMethod: 'bank_transfer',
			activePaymentNote:
				"Zelle from the Client's partner, confirmation 8F2K9QXW7LMN3P, seen on the statement Dec 28 after two reminders.",
			refundedCents: 387_550,
			paymentRecorded: { at: '2027-09-29T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' },
			refunds: [{ at: '2027-10-04T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' }],
			refundableCents: 37_450
		},
		{ ...defined(invoices[0]), id: 'in_4', activePaymentId: 'pay_4', activePaymentKind: 'stripe', refundableCents: 425_000 },
		{
			...defined(invoices[1]),
			id: 'in_9',
			status: 'void',
			reference: 'INV-0009',
			daysOverdue: 0,
			voided: { at: '2027-12-02T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' }
		},
		{
			...defined(invoices[1]),
			id: 'in_10',
			status: 'uncollectible',
			reference: 'INV-0010',
			daysOverdue: 0,
			writtenOff: { at: '2027-12-02T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' }
		}
	];

	/*
	 * #2094: a contractor's rows, one of each state they draw differently --
	 * late (Overdue, and the widest day), paid (a Paid day), void, and one
	 * with a payment on its way (#2225), the longest status words.
	 */
	const contractorInvoices: ContractorInvoice[] = [
		{ id: 'in_5', status: 'open', raisedOn: '2027-09-14', dueOn: '2027-10-14', daysOverdue: 12, paymentProcessing: false },
		{ id: 'in_6', status: 'paid', raisedOn: '2027-11-30', dueOn: '2027-12-30', paidOn: '2027-12-28', daysOverdue: 0, paymentProcessing: false },
		{ id: 'in_7', status: 'void', raisedOn: '2027-12-31', dueOn: '2028-01-30', daysOverdue: 0, paymentProcessing: false },
		{ id: 'in_8', status: 'open', raisedOn: '2028-01-04', dueOn: '2028-02-03', daysOverdue: 0, paymentProcessing: true }
	];

	// #2829: the longest figures, a four-figure Contract with a retainer
	// already billed, and the same Contract with nothing left.
	const billing = { priceCents: 450_000, billedCents: 175_000, unbilledCents: 275_000 };
	const fullyBilled = { priceCents: 450_000, billedCents: 450_000, unbilledCents: 0 };

	const worked: InvoiceHours = {
		visits: [
			{ visitId: 'v1', kind: 'daytime', minutes: 240, day: '2027-11-03', doulaName: 'Persephone Vandermeulen-Achterberg, CD(DONA)' },
			{ visitId: 'v2', kind: 'overnight', minutes: 600, day: '2027-11-05', doulaName: 'Priya Raman' }
		],
		missing: [{ visitId: 'v3', day: '2027-11-09', doulaName: 'Priya Raman' }],
		totals: [
			{ kind: 'daytime', minutes: 240, overMinutes: 0, amountCents: 16_000 },
			{ kind: 'overnight', minutes: 600, overMinutes: 0, amountCents: 50_000 }
		],
		hoursCents: 66_000,
		amountCents: 66_000,
		unbilledCents: 275_000
	};

	let { isChangingDefaults = false }: Properties = $props();

	const paymentsSettingsHref ='https://example.test/practices/practice-1/settings/payments';
	// #1280: any real IANA zone does -- this page's own "today" reads
	// don't depend on which one, only that a real name is there.
	const practiceTimezone = 'America/New_York';
	const paymentTermsDays = 30;
	const engagementDueDate = '2027-03-14';
</script>

<stack-l space="var(--space-6)">
	<h1>Invoice section</h1>

	<section>
		<h2>Clients can pay</h2>
		<InvoiceSection
			{invoices}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={false}
			isOwnerOrAdmin={false}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<section>
		<h2>An Owner: three figures, an overdue row open (#3034)</h2>
		<InvoiceSection
			{invoices}
			{billing}
			owed={{ owedCents: 425_000, overdueCents: 425_000, openCount: 1, overdueCount: 1, oldestOverdueOn: '2027-10-14' }}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={true}
			isOwnerOrAdmin={true}
			billingMode="stripe"
			paymentScheduleHref="https://example.test/payment-schedule"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<section>
		<h2>A Contract sold by the hour (#4285)</h2>
		<InvoiceSection
			invoices={[{ ...defined(invoices[1]), id: 'in_10', amountCents: 100_000, hoursCents: 135_000, visits: worked.visits }]}
			{billing}
			owed={{ owedCents: 100_000, overdueCents: 0, openCount: 1, overdueCount: 0 }}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={true}
			isOwnerOrAdmin={true}
			isSoldByTheHour
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="postpartum"
			onCreate={async () => {}}
			onLoadHours={async () => worked}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<section>
		<h2>An Owner, after money was returned</h2>
		<InvoiceSection
			invoices={refundedInvoices}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={true}
			isOwnerOrAdmin={true}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #2381: an Owner's row while a bank payment clears offers no
	     Record payment, and says when it comes back. -->
	<section>
		<h2>An Owner, while a payment is on its way</h2>
		<InvoiceSection
			invoices={[{ ...defined(invoices[1]), id: 'in_9', daysOverdue: 0, billingMode: 'stripe', paymentProcessing: true }]}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={true}
			isOwnerOrAdmin={true}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<section>
		<h2>No Invoices yet</h2>
		<InvoiceSection
			invoices={[]}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={false}
			isOwnerOrAdmin={false}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #270: Clients cannot pay this Practice yet -- an Owner gets a link
	     to the Payments settings screen, anyone else gets the same Notice
	     with no link (a Practice may have more than one Owner, and this
	     screen does not fetch the Staff roster to name one). -->
	<section>
		<h2>Clients cannot pay, seen by the Owner</h2>
		<InvoiceSection
			invoices={[]}
			contractStatus="signed"
			clientsCanPay={false}
			isOwner={true}
			isOwnerOrAdmin={true}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<section>
		<h2>Clients cannot pay, seen by anyone else</h2>
		<InvoiceSection
			invoices={[]}
			contractStatus="signed"
			clientsCanPay={false}
			isOwner={false}
			isOwnerOrAdmin={false}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #275: a Contract that cannot be billed hides Create Invoice and says
	     why, whether or not Clients can pay. -->
	<section>
		<h2>Contract not yet signed</h2>
		<InvoiceSection
			invoices={[]}
			contractStatus="sent"
			clientsCanPay={true}
			isOwner={false}
			isOwnerOrAdmin={false}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<section>
		<h2>Contract voided</h2>
		<InvoiceSection
			invoices={[]}
			contractStatus="voided"
			clientsCanPay={true}
			isOwner={false}
			isOwnerOrAdmin={false}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #2094: a contractor Doula reads each Invoice's date and status and
	     never its money (ADR-0008, amended 2026-10-26), and may still raise
	     an Invoice. Her rows, then the information line. -->
	<section>
		<h2>A contractor Doula</h2>
		<InvoiceSection
			invoices={[]}
			{contractorInvoices}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={false}
			isOwnerOrAdmin={false}
			canReadInvoiceMoney={false}
			billingMode="stripe"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #271: the Practice has never chosen a rail -- asked inline, on the
	     first Invoice raise, rather than assumed from an absent Stripe
	     Connect account. -->
	<!-- #1590: no Stripe account yet, so the first option carries its third
	     sentence -- the longest words this question has. -->
	<section>
		<h2>Billing mode not yet chosen</h2>
		<InvoiceSection
			invoices={[]}
			contractStatus="signed"
			clientsCanPay={false}
			isOwner={false}
			isOwnerOrAdmin={false}
			billingMode={undefined}
			isAskingBillingMode
			{billing}
			{isChangingDefaults}
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #2106: the same Practice before Create Invoice is pressed -- the
	     section's facts and one action, with the question not yet asked. -->
	<section>
		<h2>Billing mode not yet chosen, not yet asked</h2>
		<InvoiceSection
			invoices={[]}
			contractStatus="signed"
			clientsCanPay={false}
			isOwner={false}
			isOwnerOrAdmin={false}
			billingMode={undefined}
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #271: Owner/Admin, an open by-hand Invoice -- Record payment, Void
	     and Write off all offered; an open Invoice raised by card below
	     offers them too. -->
	<section>
		<h2>Owner or Admin: recording a Payment, voiding, or writing off</h2>
		<InvoiceSection
			{invoices}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={true}
			isOwnerOrAdmin={true}
			billingMode="by_hand"
			{billing}
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #2829: every dollar of the Contract is billed, so the section says
	     so and offers no Create Invoice. -->
	<section>
		<h2>Owner or Admin: everything billed</h2>
		<InvoiceSection
			{invoices}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={true}
			isOwnerOrAdmin={true}
			billingMode="by_hand"
			billing={fullyBilled}
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>

	<!-- #2832: a later Invoice on the rail already chosen, with the Contract
	     part billed -- the amount and the due day stated on one line, and
	     under Change, the two questions. -->
	<section>
		<h2>Owner or Admin: a balance still to bill</h2>
		<InvoiceSection
			{invoices}
			contractStatus="signed"
			clientsCanPay={true}
			isOwner={true}
			isOwnerOrAdmin={true}
			billingMode="by_hand"
			{billing}
			{isChangingDefaults}
			paymentScheduleHref="https://example.test/payment-schedule"
			{paymentsSettingsHref}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind="birth"
			{engagementDueDate}
			onCreate={async () => {}}
			onRecordPayment={async () => {}}
			onRemind={async () => {}}
			onVoidInvoice={async () => {}}
			onWriteOffInvoice={async () => {}}
			onReversePayment={async () => {}}
			onRefundPayment={async () => {}}
		/>
	</section>
</stack-l>
