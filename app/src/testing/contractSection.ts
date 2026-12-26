import type { Contract } from '#lib/contract.js';
import { addedCareStart } from '#lib/contractTerms.js';
import type { Properties } from '../routes/practices/[practiceId]/engagements/[engagementId]/ContractPane.types.js';
import type { ContractScreen } from '../routes/practices/[practiceId]/engagements/[engagementId]/contractSection.svelte.js';
import { contract, session } from '../routes/practices/[practiceId]/engagements/[engagementId]/page.fixture.js';

/**
The fixture's Contract, back in draft (#885): what only a signed one carries is dropped.
*/
export function draftOf(overrides: Partial<Contract> = {}): Contract {
	const draft: Contract = { ...contract, status: 'draft', hasSignedPdf: false };
	delete draft.sent;
	delete draft.amountChangedAt;
	delete draft.voidRequests;
	return { ...draft, ...overrides };
}

export function contractScreen(screen: Partial<ContractScreen> & Pick<ContractScreen, 'facts'>): ContractScreen {
	return {
		session: () => ({ ...session, roles: ['owner'], isContractor: false }),
		reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' }),
		acted: { say: () => {}, clear: () => {} },
		...screen
	};
}

export function contractPaneSection(section: Partial<Properties['section']> = {}): Properties['section'] {
	return {
		isRead: true,
		contract: draftOf(),
		error: '',
		isUnread: false,
		isBusy: false,
		canDecide: true,
		canReadMoney: true,
		isFormOpen: false,
		isOpenerRefocused: false,
		draft: {},
		editableFields: ['scope_of_service'],
		missingFields: [],
		price: undefined,
		isStarting: false,
		formErrors: [],
		terms: { price: '', hours: '', overnightHours: '', hourlyRate: '', overnightRate: '' },
		termsOffer: { soldBy: [], hasOvernight: false },
		canChange: true,
		changeTerms: () => {},
		isEarlierPdf: false,
		kind: 'birth',
		isRatesUnread: false,
		isRateMissing: false,
		canCreate: true,
		load: async () => {},
		loadRates: async () => {},
		create: async () => {},
		openForm: () => {},
		cancelForm: () => {},
		changeValue: () => {},
		save: async () => {},
		send: async () => {},
		remind: async () => {},
		takeBack: async () => {},
		voidContract: async () => {},
		requestVoid: async () => {},
		declineVoidRequest: async () => {},
		downloadSignedPdf: async () => {},
		startAddedCare: async () => addedCareStart(),
		addHours: async () => {},
		withdrawHours: async () => {},
		fetchAddedHoursPdf: async () => new Blob(),
		...section
	};
}
