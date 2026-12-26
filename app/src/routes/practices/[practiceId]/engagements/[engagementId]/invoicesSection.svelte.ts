import { apiFetchWithSession } from '#lib/api.js';
import { triggerBlobDownload } from '#lib/blobDownload.js';
import { formatCalendarDayNear } from '#lib/dates.js';
import {
	billingAfterRaising,
	createInvoice,
	createPaymentSchedule,
	downloadInvoicePdf,
	loadBillingMode,
	loadContractorInvoices,
	loadInvoices,
	loadMedicaidBlock,
	loadPaymentTerms,
	recordPayment,
	refundPayment,
	remindInvoice,
	reversePayment,
	setInvoiceReminders,
	voidInvoice,
	writeOffInvoice,
	type BillingMode,
	type ContractBilling,
	type ContractorInvoice,
	type ContractorOpenSummary,
	type Invoice,
	type MedicaidBlock,
	type OwedSummary,
	type PaymentMethod,
	type RaisedInvoice,
	type RefundPaymentInput
} from '#lib/invoice.js';
import { loadInvoiceHours, type HoursDays, type InvoiceHours } from '#lib/invoiceHours.js';
import type { InvoicePlan, ReminderTiming } from '#lib/invoicePlan.svelte.js';
import { isAmbientContractor } from '#lib/roles.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import type { PageData } from './$types';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { invoicesLine, type LineState, type ReadStatus } from './sectionLines.js';

export interface InvoicesScreen {
	facts: Pick<EngagementFacts, 'current' | 'changed' | 'reads'>;
	session: () => PageData['session'];
	reference: () => { practiceId: string; engagementId: string };
	/**
	The Contract's read, which decides whether there is anything to invoice yet.
	*/
	isContractRead: () => boolean;
	contractStatus: () => string | undefined;
}

const LOAD_FAILURE = "We couldn't load the Invoices.";

export class InvoicesSection {
	readonly #screen: InvoicesScreen;
	readonly #invoices = new SectionState<Invoice[]>([]);
	// A contractor reads each Invoice's dates and status and never its money (ADR-0008), in rows of their own.
	readonly #contractorInvoices = new SectionState<ContractorInvoice[]>([]);
	readonly #billingMode = new SectionState<BillingMode | undefined>(undefined);
	readonly #paymentTerms = new SectionState(0);
	#billing = $state<ContractBilling | undefined>();
	#owed = $state<OwedSummary | undefined>();
	#isOwedUnread = $state(false);
	#hasUnbilled = $state(true);
	#isSoldByTheHour = $state(false);
	#lastReminders = $state.raw<ReminderTiming[]>([]);
	#contractorOpen = $state<ContractorOpenSummary>({ openCount: 0, overdueCount: 0 });
	#medicaidBlock = $state<MedicaidBlock>();

	readonly #signedContractStatus = $derived.by(() => {
		const status = this.#screen.contractStatus();
		return status === 'draft' || status === 'sent' ? undefined : status;
	});

	readonly #line = $derived.by((): LineState => {
		const { timezone } = this.#screen.session();
		const canReadMoney = this.canReadMoney;
		let read: ReadStatus = 'ready';
		if (this.error || this.isOutOfDate || (canReadMoney && this.#isSettled && !this.#owed)) read = 'failed';
		else if (!this.#isSettled) read = 'loading';
		return invoicesLine({
			read,
			hasInvoices: this.#screen.facts.current.hasInvoices,
			isContractRead: this.isContractRead,
			isContractSigned: this.#signedContractStatus !== undefined,
			owed: canReadMoney ? this.#owed : undefined,
			open: canReadMoney ? undefined : this.#contractorOpen,
			formatDay: (day) => formatCalendarDayNear(day, timezone)
		});
	});

	// A money reader's sums are the three figures over the table, so only a contractor is told in a line.
	readonly #contractorStateLine = $derived.by((): { text: string; isOverdue: boolean } | undefined => {
		if (this.canReadMoney || this.error || this.isOutOfDate || !this.#isSettled) return;
		const { openCount, overdueCount, nextDueOn } = this.#contractorOpen;
		if (openCount === 0) return { text: 'No Invoice is open.', isOverdue: false };
		const noun = openCount === 1 ? 'Invoice' : 'Invoices';
		const late = overdueCount > 0 ? `, ${overdueCount} overdue` : '';
		const next = nextDueOn ? `, next due ${formatCalendarDayNear(nextDueOn, this.#screen.session().timezone)}` : '';
		return { text: `${openCount} ${noun} open${late}${next}.`, isOverdue: overdueCount > 0 };
	});

	/**
	Raises what the Staff member set out: one Invoice, or several of one Contract together.
	*/
	create = async ({ invoices: planned, billingMode, hours, reminders }: InvoicePlan): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		const [one, ...rest] = planned;
		const raised =
			rest.length > 0
				? await createPaymentSchedule(apiFetchWithSession, practiceId, engagementId, { billingMode, parts: planned, reminders })
				: [await createInvoice(apiFetchWithSession, practiceId, engagementId, { billingMode, ...one, hours, reminders })];
		if (reminders) this.#lastReminders = reminders;
		await this.#raised(raised);
	};

	/**
	Raises the Invoice for a service Medicaid does not cover (#3478), on the Practice's payment terms.
	*/
	createNotCovered = async (notCoveredService: string): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		await this.#raised([await createInvoice(apiFetchWithSession, practiceId, engagementId, { notCoveredService })]);
	};

	loadHours = (days: HoursDays): Promise<InvoiceHours> => loadInvoiceHours(apiFetchWithSession, this.#screen.reference(), days);

	recordPayment = async (invoiceId: string, input: { method: PaymentMethod; note?: string; paidOn: string }): Promise<void> => {
		await recordPayment(apiFetchWithSession, this.#screen.reference().practiceId, invoiceId, input);
		await this.#screen.facts.changed('paymentChanged');
	};

	remind = async (invoiceId: string): Promise<void> => {
		await remindInvoice(apiFetchWithSession, this.#screen.reference().practiceId, invoiceId);
		await this.#screen.facts.changed('invoiceReminded');
	};

	downloadPdf = async ({ id, reference }: Invoice): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		triggerBlobDownload(await downloadInvoicePdf(apiFetchWithSession, practiceId, engagementId, id), `invoice-${reference}.pdf`);
	};

	setReminders = async (invoiceId: string, reminders: ReminderTiming[]): Promise<void> => {
		await setInvoiceReminders(apiFetchWithSession, this.#screen.reference().practiceId, invoiceId, reminders);
		await this.#screen.facts.changed('invoiceReminded');
	};

	reversePayment = async (invoiceId: string, paymentId: string, reason: string): Promise<void> => {
		await reversePayment(apiFetchWithSession, this.#screen.reference().practiceId, invoiceId, paymentId, reason);
		await this.#screen.facts.changed('paymentChanged');
	};

	refundPayment = async (invoiceId: string, paymentId: string, input: RefundPaymentInput): Promise<void> => {
		await refundPayment(apiFetchWithSession, this.#screen.reference().practiceId, invoiceId, paymentId, input);
		await this.#screen.facts.changed('paymentChanged');
	};

	voidInvoice = async (invoiceId: string): Promise<void> => {
		await voidInvoice(apiFetchWithSession, this.#screen.reference().practiceId, invoiceId);
		await this.#screen.facts.changed('invoiceClosed');
	};

	writeOffInvoice = async (invoiceId: string): Promise<void> => {
		await writeOffInvoice(apiFetchWithSession, this.#screen.reference().practiceId, invoiceId);
		await this.#screen.facts.changed('invoiceClosed');
	};

	constructor(screen: InvoicesScreen) {
		this.#screen = screen;
		screen.facts.reads({
			invoices: () => this.reload(),
			medicaidBlock: () => this.#loadMedicaidBlock(),
			// A contractor's new row carries no amount to splice, so the list is read.
			owed: () => (this.canReadMoney ? this.#refreshOwed() : this.reload())
		});
	}

	get #isSettled(): boolean {
		const list = this.canReadMoney ? this.#invoices : this.#contractorInvoices;
		return list.hasSettled && this.#billingMode.hasSettled;
	}

	async #raised(raised: readonly (Invoice | RaisedInvoice)[]): Promise<void> {
		this.#billingMode.value = raised[0]!.billingMode;
		// A contractor's 201 names no amount, so the new row is read back rather than spliced.
		const priced = raised.filter((invoice) => 'amountCents' in invoice);
		if (!this.canReadMoney || priced.length === 0) {
			await this.#screen.facts.changed('invoiceRaised');
			return;
		}
		this.#invoices.value = [...priced, ...this.#invoices.value];
		for (const { amountCents } of priced) {
			if (this.#billing) this.#billing = billingAfterRaising(this.#billing, amountCents);
		}
		void this.#screen.facts.changed('invoiceRaised');
	}

	async #loadPaymentTerms(): Promise<void> {
		const { practiceId } = this.#screen.reference();
		await this.#paymentTerms.load(() => loadPaymentTerms(apiFetchWithSession, practiceId), "We couldn't load the payment terms.", {
			hold: 'payment-terms',
			select: (terms) => terms.netDays
		});
	}

	async #loadMedicaidBlock(): Promise<void> {
		const { practiceId, engagementId } = this.#screen.reference();
		try {
			this.#medicaidBlock = await loadMedicaidBlock(apiFetchWithSession, practiceId, engagementId);
		} catch {
			this.#medicaidBlock = undefined;
		}
	}

	// What is owed is the BFF's sum over every open Invoice; a read that fails says so rather than keep a stale figure.
	async #refreshOwed(): Promise<void> {
		const { practiceId, engagementId } = this.#screen.reference();
		try {
			const read = await loadInvoices(apiFetchWithSession, practiceId, engagementId);
			// The rows too: a new one comes back with the days its reminders go.
			this.#invoices.value = read.invoices;
			this.#owed = read.owed;
			this.#isOwedUnread = false;
		} catch {
			this.#owed = undefined;
			this.#isOwedUnread = true;
		}
	}

	async load(): Promise<void> {
		await Promise.all([this.reload(), this.#loadPaymentTerms()]);
	}

	/**
	Everything but the payment terms, which no act on the record changes.
	*/
	async reload(): Promise<void> {
		const { practiceId, engagementId } = this.#screen.reference();
		if (this.canReadMoney) {
			await this.#invoices.load(() => loadInvoices(apiFetchWithSession, practiceId, engagementId), LOAD_FAILURE, {
				hold: 'invoices',
				select: (read) => read.invoices,
				apply: (read) => {
					this.#billing = read.billing;
					this.#owed = read.owed;
					this.#isOwedUnread = false;
					this.#isSoldByTheHour = read.soldByTheHour;
					this.#lastReminders = read.lastReminders;
				}
			});
		} else {
			await this.#contractorInvoices.load(() => loadContractorInvoices(apiFetchWithSession, practiceId, engagementId), LOAD_FAILURE, {
				hold: 'contractor-invoices',
				select: (read) => read.invoices,
				apply: (read) => {
					this.#hasUnbilled = read.hasUnbilled;
					this.#contractorOpen = read.open;
					this.#isSoldByTheHour = read.soldByTheHour;
					this.#lastReminders = read.lastReminders;
				}
			});
		}
		await this.#billingMode.load(() => loadBillingMode(apiFetchWithSession, practiceId), "We couldn't load how this Practice bills.", {
			hold: 'billing-mode'
		});
		await this.#loadMedicaidBlock();
	}

	get canReadMoney(): boolean {
		return !isAmbientContractor(this.#screen.session());
	}

	get isContractRead(): boolean {
		return this.#screen.isContractRead();
	}

	/**
	The Contract's status once it can be invoiced against; a Draft and a Sent one cannot.
	*/
	get signedContractStatus(): string | undefined {
		return this.#signedContractStatus;
	}

	get line(): LineState {
		return this.#line;
	}

	get contractorStateLine(): { text: string; isOverdue: boolean } | undefined {
		return this.#contractorStateLine;
	}

	/**
	A read after the first one failed: the rows stand, and no figure does.
	*/
	get isOutOfDate(): boolean {
		return this.#invoices.isOutOfDate || this.#contractorInvoices.isOutOfDate || this.#isOwedUnread;
	}

	get error(): string {
		if (this.isOutOfDate) return '';
		return this.#invoices.error || this.#contractorInvoices.error;
	}

	get billingModeError(): string {
		return this.#billingMode.error;
	}

	get paymentTermsError(): string {
		return this.#paymentTerms.error;
	}

	// An unread list is not "No Invoices yet.", and an unread billing mode is not a way to send one.
	get isReady(): boolean {
		return this.#paymentTerms.value > 0 && this.#isSettled && !this.error;
	}

	get invoices(): Invoice[] {
		return this.#invoices.value;
	}

	get contractorInvoices(): ContractorInvoice[] {
		return this.#contractorInvoices.value;
	}

	get billingMode(): BillingMode | undefined {
		return this.#billingMode.value;
	}

	get billing(): ContractBilling | undefined {
		return this.isOutOfDate ? undefined : this.#billing;
	}

	get owed(): OwedSummary | undefined {
		return this.isOutOfDate ? undefined : this.#owed;
	}

	get hasUnbilled(): boolean {
		return this.#hasUnbilled;
	}

	get isSoldByTheHour(): boolean {
		return this.#isSoldByTheHour;
	}

	get lastReminders(): ReminderTiming[] {
		return this.#lastReminders;
	}

	get paymentTermsDays(): number {
		return this.#paymentTerms.value;
	}

	get medicaidBlock(): MedicaidBlock | undefined {
		return this.#medicaidBlock;
	}
}
