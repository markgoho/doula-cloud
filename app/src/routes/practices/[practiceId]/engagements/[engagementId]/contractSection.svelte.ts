import { SvelteDate } from 'svelte/reactivity';
import type { ActStatus } from '#lib/actStatus.svelte.js';
import { apiFetchWithSession } from '#lib/api.js';
import { triggerBlobDownload } from '#lib/blobDownload.js';
import {
	createContract,
	declineContractVoidRequest,
	downloadSignedContractPdf,
	editableMergeFields,
	editableValues,
	loadContract,
	missingMergeFieldKeys,
	remindContract,
	requestContractVoid,
	saveContractValues,
	sendContract,
	setMergeFieldValue,
	voidContract,
	type Contract
} from '#lib/contract.js';
import { formatCalendarDayNear } from '#lib/dates.js';
import { isErased } from '#lib/clientStanding.js';
import { loadRates, type Rate } from '#lib/rates.js';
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
	readonly #rates = new SectionState<Rate[] | undefined>(undefined);
	#isRead = $state(false);
	#isFormOpen = $state(false);
	#draft = $state<Record<string, string>>({});
	#isOpenerRefocused = $state(false);

	readonly #editableFields = $derived.by(() => {
		const contract = this.#contract.value;
		return contract ? editableMergeFields(contract.mergeFields) : [];
	});

	readonly #missingFields = $derived.by(() => {
		const contract = this.#contract.value;
		return contract ? missingMergeFieldKeys(contract.mergeFields, contract.values) : [];
	});

	readonly #feeRows = $derived.by((): { label: string; value: string }[] => {
		const price = this.#contract.value?.values.price;
		return price ? [{ label: 'Fee', value: price }] : [];
	});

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
		const kind = this.#screen.facts.current.kind;
		return typeof this.#rates.value?.find((rate) => rate.kind === kind)?.amountCents === 'number';
	});

	// The new Draft's merge fields are what is left to do, so creating one opens them at once, where it has any.
	create = async (): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		const isCreated = await this.#contract.mutate(
			() => createContract(apiFetchWithSession, practiceId, engagementId),
			'We could not create the Contract.'
		);
		if (!isCreated) return;
		if (this.#editableFields.length > 0) this.openForm();
		await this.#screen.facts.changed('contractChanged');
	};

	openForm = (): void => {
		this.#isOpenerRefocused = false;
		this.#draft = { ...this.#contract.value?.values };
		this.#screen.acted.clear();
		this.#contract.error = '';
		this.#isFormOpen = true;
	};

	cancelForm = (): void => {
		this.#contract.error = '';
		this.#isFormOpen = false;
		this.#isOpenerRefocused = true;
	};

	changeValue = (key: string, value: string): void => {
		this.#draft = setMergeFieldValue(this.#draft, key, value);
	};

	save = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		const { practiceId, engagementId } = this.#screen.reference();
		const isSaved = await this.#contract.mutate(
			() => saveContractValues(apiFetchWithSession, practiceId, engagementId, editableValues(this.#draft)),
			'We could not save the Contract.'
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
			'We could not send the Contract.'
		);
		if (!isSent) return;
		this.#screen.acted.say('Contract sent.');
		await this.#screen.facts.changed('contractChanged');
	};

	// ContractStatus shows a refusal beside its own Button, so this and the three writes below throw it.
	remind = async (): Promise<void> => {
		this.#screen.acted.clear();
		const { practiceId, engagementId } = this.#screen.reference();
		this.#contract.value = await remindContract(apiFetchWithSession, practiceId, engagementId);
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

	downloadSignedPdf = async (): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		const blob = await downloadSignedContractPdf(apiFetchWithSession, practiceId, engagementId);
		triggerBlobDownload(blob, 'signed-contract.pdf');
	};

	loadRates = async (): Promise<void> => {
		const { practiceId } = this.#screen.reference();
		await this.#rates.load(
			async () => {
				const { rates } = await loadRates(apiFetchWithSession, practiceId);
				return rates;
			},
			'We could not load the rates.',
			{ hold: 'rates' }
		);
	};

	constructor(screen: ContractScreen) {
		this.#screen = screen;
		screen.facts.reads({ rates: () => this.#loadRatesWhenStartable() });
	}

	#dayOf(instant: string): string {
		const { timezone } = this.#screen.session();
		return formatCalendarDayNear(dayIn(new SvelteDate(instant), timezone), timezone);
	}

	// The rates decide whether a Contract can be created, so they are read only while one can be: with none, or a voided one (#2260).
	async #loadRatesWhenStartable(): Promise<void> {
		const contract = this.#contract.value;
		const isStartable = contract === undefined || contract.status === 'voided';
		if (!isStartable || this.#rates.value !== undefined) return;
		await this.loadRates();
	}

	async load(): Promise<void> {
		if (this.#screen.facts.current.hasContract) {
			const { practiceId, engagementId } = this.#screen.reference();
			await this.#contract.load(
				() => loadContract(apiFetchWithSession, practiceId, engagementId),
				'We could not load the Contract.',
				{ hold: 'contract', canRedraw: () => !this.#isFormOpen }
			);
		}
		this.#isRead = true;
		await this.#loadRatesWhenStartable();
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

	get feeRows(): { label: string; value: string }[] {
		return this.#feeRows;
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
