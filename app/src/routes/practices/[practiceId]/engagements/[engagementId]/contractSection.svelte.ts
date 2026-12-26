import { SvelteDate } from 'svelte/reactivity';
import type { ActStatus } from '#lib/actStatus.svelte.js';
import { ContractMoved, addHours, downloadAddedHoursPdf, withdrawHours, type AskedCare } from '#lib/addedHours.js';
import { apiFetchWithSession } from '#lib/api.js';
import { triggerBlobDownload } from '#lib/blobDownload.js';
import {
	CONTRACT_CHANGED,
	createContract,
	declineContractVoidRequest,
	downloadSignedContractPdf,
	editableMergeFields,
	editableValues,
	loadContract,
	loadContractSoldAs,
	missingMergeFieldKeys,
	remindContract,
	requestContractVoid,
	saveContractValues,
	sendContract,
	takeBackContract,
	voidContract,
	type Contract
} from '#lib/contract.js';
import type { ContractSoldAs } from '#lib/bff.generated.js';
import { addedCareStart, askedTerms, hasTermsToAsk, soldOf, startingTerms, TERMS_FIELD_IDS, termsOffer, type ContractTerms, type TermsDraft, type TermsOffer } from '#lib/contractTerms.js';
import { formatCalendarDayNear } from '#lib/dates.js';
import { errorsFromCause, isFormErrors, RefusalError, type FormError } from '#lib/formErrors.js';
import { formatAmount } from '#lib/invoice.js';
import { isErased } from '#lib/clientStanding.js';
import { loadRates, type RatesResponse } from '#lib/rates.js';
import { isAmbientContractor, isOwnerOrAdmin } from '#lib/roles.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import { dayIn } from '#lib/zonedTime.js';
import type { PageData } from './$types';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { contractLine, type LineState, type ReadStatus } from './sectionLines.js';

export interface ContractScreen {
	facts: Pick<EngagementFacts, 'current' | 'changed' | 'reads'>;
	session: () => PageData['session'];
	reference: () => { practiceId: string; engagementId: string };
	/**
	The status a save or a send leaves on the record. The screen's, because the invite beside Send says through the same one.
	*/
	acted: Pick<ActStatus, 'say' | 'clear'>;
}

export class ContractSection {
	readonly #screen: ContractScreen;
	readonly #contract = new SectionState<Contract | undefined>(undefined);
	// A contractor may not read the rate card, so holds only which ways the care is sold.
	readonly #rates = new SectionState<RatesResponse | ContractSoldAs | undefined>(undefined);
	#isRead = $state(false);
	#isFormOpen = $state(false);
	#isStarting = $state(false);
	#typedValues = $state<Record<string, string>>({});
	#typedTerms = $state<Partial<TermsDraft>>({});
	#formErrors = $state<FormError[]>([]);
	#isOpenerRefocused = $state(false);

	readonly #editableFields = $derived.by(() => {
		const contract = this.#contract.value;
		return contract ? editableMergeFields(contract.mergeFields) : [];
	});

	readonly #missingFields = $derived.by(() => {
		const contract = this.#contract.value;
		return contract ? missingMergeFieldKeys(contract.mergeFields, contract.values) : [];
	});

	// Over what is stored, so a Draft that moved under the form keeps what was typed and takes the rest.
	readonly #draft = $derived({ ...this.#contract.value?.values, ...this.#typedValues });

	readonly #price = $derived.by(() => {
		const cents = this.#contract.value?.amountCents;
		return cents === undefined ? undefined : formatAmount(cents);
	});

	readonly #standing = $derived(this.#contract.value?.status === 'voided' ? undefined : this.#contract.value);

	readonly #offer = $derived.by((): TermsOffer => {
		const { soldBy, hasOvernight, canAddOvernight, hasIncluded } = termsOffer(this.#screen.facts.current.kind, this.#standing, this.#rates.value);
		const isDecider = isOwnerOrAdmin(this.#screen.session());
		const isAdded = canAddOvernight === true && this.#typedTerms.isOvernightAdded === true;
		return {
			soldBy: isDecider || soldBy.includes('hour') ? soldBy : [],
			hasOvernight: hasOvernight || isAdded,
			canAddOvernight: canAddOvernight === true && isDecider && !isAdded,
			hasIncluded: hasIncluded === true && isDecider
		};
	});

	readonly #card = $derived.by((): RatesResponse | undefined => {
		const read = this.#rates.value;
		return read && 'rates' in read ? read : undefined;
	});

	readonly #terms = $derived.by((): TermsDraft => ({
		...startingTerms(this.#offer, this.#screen.facts.current.kind, this.#standing, this.#card),
		...this.#typedTerms
	}));

	readonly #line = $derived.by((): LineState => {
		const contract = this.#contract.value;
		let read: ReadStatus = 'loading';
		if (this.#contract.error) read = 'failed';
		else if (this.#isRead || this.#contract.hasSettled) read = 'ready';
		return contractLine({
			read,
			hasContract: this.#screen.facts.current.hasContract,
			status: contract?.status,
			signedOn: contract?.signed ? this.#dayOf(contract.signed.at) : undefined,
			sentOn: contract?.sent ? this.#dayOf(contract.sent.at) : undefined,
			hasOpenVoidRequest: (contract?.voidRequests ?? []).some((request) => request.status === 'open')
		});
	});

	readonly #hasRate = $derived.by(() => {
		const { kind } = this.#screen.facts.current;
		const sold = soldOf(kind, this.#rates.value);
		return sold.price || (kind === 'postpartum' && sold.hour);
	});

	// A blank merge field is what is left to do on a new Draft, so creating one with any opens them at once.
	#create = async (terms?: ContractTerms): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		const isCreated = await this.#contract.mutate(
			() => this.#refusable(() => createContract(apiFetchWithSession, practiceId, engagementId, terms)),
			"We couldn't make the Contract. Try again."
		);
		if (!isCreated) return;
		if (this.#missingFields.length > 0) this.openForm();
		else this.#isFormOpen = false;
		await this.#screen.facts.changed('contractChanged');
	};

	// Care sold by the hour has hours to ask for before there is a Draft to hold them.
	create = async (): Promise<void> => {
		if (this.#offer.soldBy.includes('hour')) {
			this.#open(true);
			return;
		}
		await this.#create();
	};

	openForm = (): void => {
		this.#open(false);
	};

	cancelForm = (): void => {
		this.#contract.error = '';
		this.#formErrors = [];
		this.#isFormOpen = false;
		this.#isOpenerRefocused = true;
	};

	changeValue = (key: string, value: string): void => {
		this.#typedValues = { ...this.#typedValues, [key]: value };
	};

	changeTerms = (change: Partial<TermsDraft>): void => {
		this.#typedTerms = { ...this.#typedTerms, ...change };
	};

	save = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		this.#formErrors = [];
		this.#contract.error = '';
		// Terms nobody touched are left out, so the Contract keeps the ones it has.
		const isAsked = hasTermsToAsk(this.#offer) && (this.#isStarting || Object.keys(this.#typedTerms).length > 0);
		const asked = isAsked ? askedTerms(this.#terms, this.#offer, this.canDecide) : undefined;
		if (isFormErrors(asked)) {
			this.#formErrors = asked;
			return;
		}
		if (this.#isStarting) {
			await this.#create(asked);
			return;
		}
		const isSaved = await this.#contract.mutate(
			() => this.#refusable(() => this.#saveOver(asked)),
			"We couldn't save the Contract. Try again."
		);
		if (!isSaved) return;
		this.#isFormOpen = false;
		this.#screen.acted.say('Contract saved.');
		await this.#screen.facts.changed('contractChanged');
	};

	send = async (): Promise<void> => {
		this.#screen.acted.clear();
		const { practiceId, engagementId } = this.#screen.reference();
		const isSent = await this.#contract.mutate(
			() => sendContract(apiFetchWithSession, practiceId, engagementId),
			"We couldn't send the Contract. Try again."
		);
		if (!isSent) return;
		this.#screen.acted.say('Contract sent.');
		await this.#screen.facts.changed('contractChanged');
	};

	// ContractStatus shows a refusal beside its own Button, so this and the four writes below throw it.
	remind = async (): Promise<void> => {
		this.#screen.acted.clear();
		const { practiceId, engagementId } = this.#screen.reference();
		this.#contract.value = await remindContract(apiFetchWithSession, practiceId, engagementId);
		await this.#screen.facts.changed('contractChanged');
	};

	takeBack = async (): Promise<void> => {
		this.#screen.acted.clear();
		const { practiceId, engagementId } = this.#screen.reference();
		this.#contract.value = await takeBackContract(apiFetchWithSession, practiceId, engagementId);
		this.#screen.acted.say("Contract taken back. It's a draft again.");
		await this.#screen.facts.changed('contractChanged');
	};

	voidContract = async (): Promise<void> => {
		if (!this.#contract.value) return;
		const { practiceId, engagementId } = this.#screen.reference();
		this.#contract.value = await voidContract(apiFetchWithSession, practiceId, engagementId);
		await this.#screen.facts.changed('contractVoided');
	};

	requestVoid = async (reason: string): Promise<void> => {
		if (!this.#contract.value) return;
		const { practiceId, engagementId } = this.#screen.reference();
		this.#contract.value = await requestContractVoid(apiFetchWithSession, practiceId, engagementId, reason);
		void this.#screen.facts.changed('contractChanged');
	};

	declineVoidRequest = async (requestId: string, reason: string): Promise<void> => {
		if (!this.#contract.value) return;
		const { practiceId, engagementId } = this.#screen.reference();
		this.#contract.value = await declineContractVoidRequest(
			apiFetchWithSession,
			practiceId,
			engagementId,
			requestId,
			reason
		);
		void this.#screen.facts.changed('contractChanged');
	};

	// The pane shows a refusal of these two beside its own controls, over the Contract as it is now.
	addHours = async (asked: AskedCare): Promise<void> => {
		const { amountCents = 0 } = this.#contract.value ?? {};
		await this.#moveHours(() => addHours(apiFetchWithSession, this.#screen.reference(), asked, amountCents));
	};

	withdrawHours = async (id: string): Promise<void> => {
		await this.#moveHours(() => withdrawHours(apiFetchWithSession, this.#screen.reference(), id));
	};

	// Read when asked for, because no other part of a signed Contract needs the rates.
	startAddedCare = async (): Promise<ReturnType<typeof addedCareStart>> => {
		if (this.#card === undefined) await this.loadRates();
		return addedCareStart(this.#card);
	};

	fetchAddedHoursPdf = (id: string): Promise<Blob> => downloadAddedHoursPdf(apiFetchWithSession, this.#screen.reference(), id);

	downloadSignedPdf = async (): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		const blob = await downloadSignedContractPdf(apiFetchWithSession, practiceId, engagementId);
		triggerBlobDownload(blob, 'signed-contract.pdf');
	};

	loadRates = async (): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		await this.#rates.load(
			(): Promise<RatesResponse | ContractSoldAs> =>
				this.canReadMoney
					? loadRates(apiFetchWithSession, practiceId)
					: loadContractSoldAs(apiFetchWithSession, practiceId, engagementId),
			"We couldn't load the rates.",
			{ hold: 'rates' }
		);
	};

	constructor(screen: ContractScreen) {
		this.#screen = screen;
		screen.facts.reads({ rates: () => this.#loadRatesWhenAsked(), contract: () => this.#loadOpenInvoices() });
	}

	async #moveHours(write: () => Promise<Contract>): Promise<void> {
		const { practiceId, engagementId } = this.#screen.reference();
		try {
			this.#contract.value = await write();
		} catch (error_) {
			if (error_ instanceof ContractMoved) this.#contract.value = error_.contract;
			else if (error_ instanceof RefusalError) this.#contract.value = await loadContract(apiFetchWithSession, practiceId, engagementId);
			if (error_ instanceof RefusalError) await this.#screen.facts.changed('contractHoursMoved');
			throw error_;
		}
		await this.#screen.facts.changed('contractChanged');
	}

	#open(isStarting: boolean): void {
		this.#isStarting = isStarting;
		this.#isOpenerRefocused = false;
		this.#typedValues = {};
		this.#typedTerms = {};
		this.#formErrors = [];
		this.#screen.acted.clear();
		this.#contract.error = '';
		this.#isFormOpen = true;
	}

	// A refusal named for a field is kept beside it; the section keeps the message either way.
	async #refusable(write: () => Promise<Contract>): Promise<Contract> {
		try {
			return await write();
		} catch (error_) {
			if (error_ instanceof RefusalError && error_.details) this.#formErrors = errorsFromCause(error_, TERMS_FIELD_IDS);
			throw error_;
		}
	}

	async #saveOver(terms: ContractTerms | undefined): Promise<Contract> {
		const { practiceId, engagementId } = this.#screen.reference();
		const { revision } = this.#contract.value ?? {};
		try {
			return await saveContractValues(apiFetchWithSession, practiceId, engagementId, {
				values: editableValues(this.#draft),
				terms,
				revision
			});
		} catch (error_) {
			if (error_ instanceof RefusalError && error_.code === CONTRACT_CHANGED) {
				this.#contract.value = await loadContract(apiFetchWithSession, practiceId, engagementId);
				if (this.#contract.value?.status !== 'draft') this.#isFormOpen = false;
			}
			throw error_;
		}
	}

	#dayOf(instant: string): string {
		const { timezone } = this.#screen.session();
		return formatCalendarDayNear(dayIn(new SvelteDate(instant), timezone), timezone);
	}

	// The rates decide whether a Contract can be created, so they are read while one can be, with none or a voided one (#2260),
	// and while a Draft for postpartum care can still change how it is sold.
	async #loadRatesWhenAsked(): Promise<void> {
		const contract = this.#standing;
		const isAsked = contract === undefined || (contract.status === 'draft' && this.#screen.facts.current.kind === 'postpartum');
		if (!isAsked || this.#rates.value !== undefined) return;
		await this.loadRates();
	}

	// Only a Signed Contract's void asks about its open Invoices, and only an Owner or Admin voids one.
	async #loadOpenInvoices(): Promise<void> {
		if (this.canDecide && this.status === 'signed') await this.load();
	}

	async load(): Promise<void> {
		if (this.#screen.facts.current.hasContract) {
			if (!this.contract && !this.error) this.#isRead = false;
			const { practiceId, engagementId } = this.#screen.reference();
			await this.#contract.load(
				() => loadContract(apiFetchWithSession, practiceId, engagementId),
				"We couldn't load the Contract.",
				{ hold: 'contract', canRedraw: () => !this.#isFormOpen }
			);
		}
		this.#isRead = true;
		await this.#loadRatesWhenAsked();
	}

	/**
	Whether the Contract has been asked for and answered, or the Engagement has none to ask for.
	*/
	get isRead(): boolean {
		return this.#isRead;
	}

	get contract(): Contract | undefined {
		return this.#contract.value;
	}

	get status(): Contract['status'] | undefined {
		return this.#contract.value?.status;
	}

	get line(): LineState {
		return this.#line;
	}

	get error(): string {
		return this.#contract.error;
	}

	// A Contract that exists and could not be read is never drawn as "No Contract yet."
	get isUnread(): boolean {
		return this.#screen.facts.current.hasContract && !this.#contract.value && this.#contract.error !== '';
	}

	get isBusy(): boolean {
		return this.#contract.isBusy;
	}

	get canDecide(): boolean {
		return isOwnerOrAdmin(this.#screen.session());
	}

	get canReadMoney(): boolean {
		return !isAmbientContractor(this.#screen.session());
	}

	get isFormOpen(): boolean {
		return this.#isFormOpen;
	}

	get isOpenerRefocused(): boolean {
		return this.#isOpenerRefocused;
	}

	get draft(): Record<string, string> {
		return this.#draft;
	}

	get editableFields(): string[] {
		return this.#editableFields;
	}

	get missingFields(): string[] {
		return this.#missingFields;
	}

	get price(): string | undefined {
		return this.#price;
	}

	get isStarting(): boolean {
		return this.#isStarting;
	}

	get formErrors(): FormError[] {
		return this.#formErrors;
	}

	get terms(): TermsDraft {
		return this.#terms;
	}

	get termsOffer(): TermsOffer {
		return this.#offer;
	}

	get canChange(): boolean {
		return this.#editableFields.length > 0 || hasTermsToAsk(this.#offer);
	}

	// A draft or a sent Contract has no PDF of its own, so a signed one here is an earlier Contract's (#1229).
	get isEarlierPdf(): boolean {
		const contract = this.#contract.value;
		return (
			!!contract?.hasSignedPdf &&
			(contract.status === 'draft' || contract.status === 'sent') &&
			(contract.earlier?.length ?? 0) > 0
		);
	}

	get kind(): string {
		return this.#screen.facts.current.kind;
	}

	// Holds through a retry, so the way to read them again stays on the page.
	get isRatesUnread(): boolean {
		const { value, error, isBusy, hasSettled } = this.#rates;
		return error !== '' || (value === undefined && isBusy && hasSettled);
	}

	get isRateMissing(): boolean {
		return this.#rates.value !== undefined && !this.#hasRate;
	}

	// Block over warn: the BFF refuses a Contract with no rate for the kind (#967), or for an erased Client.
	get canCreate(): boolean {
		return this.#hasRate && !isErased({ standing: this.#screen.facts.current.clientStanding });
	}
}
