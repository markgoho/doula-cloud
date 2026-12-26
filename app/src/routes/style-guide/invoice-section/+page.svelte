<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		asking?: 'invoice' | 'hours';
	}

	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Invoice section, sending an Invoice', props: { asking: 'invoice' } },
		{ name: 'Invoice section, billing the hours worked', props: { asking: 'hours' } }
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
	const billing = { contractId: 'c_1', priceCents: 450_000, billedCents: 175_000, unbilledCents: 275_000 };
	const fullyBilled = { contractId: 'c_1', priceCents: 450_000, billedCents: 450_000, unbilledCents: 0 };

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

	let { asking }: Properties = $props();

	const nothing = async () => {};

	/*
	 * #1280: any real IANA zone does. Today here depends on it and on nothing else,
	 * only that a real name is there.
	 */
	const shared = {
		contractStatus: 'signed',
		clientsCanPay: true,
		isOwner: true,
		isOwnerOrAdmin: true,
		billingMode: 'stripe' as const,
		clientName: 'Persephone Vandermeulen-Achterberg',
		paymentsSettingsHref: 'https://example.test/practices/practice-1/settings/payments',
		practiceTimezone: 'America/New_York',
		paymentTermsDays: 30,
		engagementKind: 'birth',
		engagementDueDate: '2027-03-14',
		onCreate: nothing,
		onRecordPayment: nothing,
		onRemind: nothing,
		onDownloadPdf: nothing,
		onSetReminders: nothing,
		onVoidInvoice: nothing,
		onWriteOffInvoice: nothing,
		onReversePayment: nothing,
		onRefundPayment: nothing
	};
	const doula = { isOwner: false, isOwnerOrAdmin: false };
	const nothingOwed = { owedCents: 0, overdueCents: 0, openCount: 0, overdueCount: 0 };
	const overdue = { owedCents: 425_000, overdueCents: 425_000, openCount: 1, overdueCount: 1, oldestOverdueOn: '2027-10-14' };
	const reminders: Invoice = {
		...defined(invoices[1]),
		id: 'in_11',
		reference: 'INV-0011',
		amountCents: 125_000,
		daysOverdue: 0,
		dueOn: '2028-02-03',
		reminded: undefined,
		sent: { at: '2027-11-30T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' },
		reminders: [
			{ timing: 'before', on: '2028-01-31', state: 'on', by: 'Anne-Marie Ochieng-Whitfield' },
			{ timing: 'after', on: '2028-02-06', state: 'off' }
		]
	};
</script>

<stack-l space="var(--space-6)">
	<h1>Invoice section</h1>

	{#if asking}
		<section>
			<h2>{asking === 'hours' ? 'Billing the hours worked (#4285)' : 'Sending an Invoice (#3299)'}</h2>
			<InvoiceSection {...shared} {asking} invoices={[]} {billing} owed={nothingOwed} onLoadHours={async () => worked} />
		</section>
		<section>
			<h2>How this Practice bills, asked the first time (#271)</h2>
			<!-- #1590: no Stripe account yet, so the first option carries its third sentence, the longest words this question has. -->
			<InvoiceSection {...shared} {...doula} {asking} invoices={[]} billingMode={undefined} clientsCanPay={false} {billing} owed={nothingOwed} onLoadHours={async () => worked} />
		</section>
	{:else}
		<section>
			<h2>An Owner: one paid, one overdue, one with its reminders to come (#3299)</h2>
			<InvoiceSection {...shared} invoices={[...invoices, reminders]} billing={{ ...billing, priceCents: 1_250_000 }} owed={overdue} />
		</section>

		<section>
			<h2>A Doula, who may send an Invoice and not settle one</h2>
			<InvoiceSection {...shared} {...doula} {invoices} />
		</section>

		<section>
			<h2>A Contract sold by the hour (#4285)</h2>
			<InvoiceSection
				{...shared}
				invoices={[{ ...defined(invoices[1]), id: 'in_12', amountCents: 100_000, hoursCents: 135_000, visits: worked.visits }]}
				{billing}
				owed={{ owedCents: 100_000, overdueCents: 0, openCount: 1, overdueCount: 0 }}
				isSoldByTheHour
				engagementKind="postpartum"
				onLoadHours={async () => worked}
			/>
		</section>

		<section>
			<h2>An Owner, after money was returned</h2>
			<InvoiceSection {...shared} invoices={refundedInvoices} {billing} owed={nothingOwed} />
		</section>

		<!-- #2381: an Owner's row while a bank payment clears offers no
		     Record payment, and says when it comes back. -->
		<section>
			<h2>An Owner, while a payment is on its way</h2>
			<InvoiceSection {...shared} invoices={[{ ...defined(invoices[1]), id: 'in_13', daysOverdue: 0, billingMode: 'stripe', paymentProcessing: true }]} />
		</section>

		<section>
			<h2>No Invoices yet</h2>
			<InvoiceSection {...shared} invoices={[]} {billing} owed={nothingOwed} />
		</section>

		<!-- #270: an Owner gets a link to the Payments settings screen, anyone
		     else the same Notice with no link. -->
		<section>
			<h2>Clients cannot pay, seen by the Owner</h2>
			<InvoiceSection {...shared} invoices={[]} clientsCanPay={false} />
		</section>

		<section>
			<h2>Clients cannot pay, seen by anyone else</h2>
			<InvoiceSection {...shared} {...doula} invoices={[]} clientsCanPay={false} />
		</section>

		<!-- #275: a Contract that cannot be billed says why in the button's place. -->
		<section>
			<h2>Contract not yet signed</h2>
			<InvoiceSection {...shared} {...doula} invoices={[]} contractStatus="sent" />
		</section>

		<section>
			<h2>Contract voided</h2>
			<InvoiceSection {...shared} {...doula} invoices={[]} contractStatus="voided" />
		</section>

		<!-- #2094: a contractor Doula reads each Invoice's date and status and
		     never its money (ADR-0008), and may still raise one. -->
		<section>
			<h2>A contractor Doula</h2>
			<InvoiceSection {...shared} {...doula} invoices={[]} {contractorInvoices} canReadInvoiceMoney={false} />
		</section>

		<!-- #2829: every dollar of the Contract is billed, so there is nothing to send. -->
		<section>
			<h2>Everything billed</h2>
			<InvoiceSection {...shared} {invoices} billing={fullyBilled} owed={overdue} />
		</section>
	{/if}
</stack-l>
