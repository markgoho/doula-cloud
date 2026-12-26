import type { Snippet } from 'svelte';
import type { AgreedFee } from '#lib/engagementDetail.js';
import type { SignInInvite } from '#lib/portalInvite.js';
import type { ContractSection } from './contractSection.svelte.js';
import type { PageData } from './$types';

export interface Properties {
	section: Pick<
		ContractSection,
		| 'isRead'
		| 'contract'
		| 'error'
		| 'isUnread'
		| 'isBusy'
		| 'canDecide'
		| 'canReadMoney'
		| 'isFormOpen'
		| 'isOpenerRefocused'
		| 'draft'
		| 'editableFields'
		| 'missingFields'
		| 'price'
		| 'isStarting'
		| 'formErrors'
		| 'terms'
		| 'termsOffer'
		| 'canChange'
		| 'changeTerms'
		| 'isEarlierPdf'
		| 'kind'
		| 'isRatesUnread'
		| 'isRateMissing'
		| 'canCreate'
		| 'load'
		| 'loadRates'
		| 'create'
		| 'openForm'
		| 'cancelForm'
		| 'changeValue'
		| 'save'
		| 'send'
		| 'remind'
		| 'takeBack'
		| 'voidContract'
		| 'requestVoid'
		| 'declineVoidRequest'
		| 'downloadSignedPdf'
		| 'fetchAddedHoursPdf'
		| 'startAddedCare'
		| 'addHours'
		| 'withdrawHours'
	>;
	session: PageData['session'];
	reference: { practiceId: string; engagementId: string };
	clientName: string;
	yourFee?: AgreedFee;
	/**
	Care goes on and the Client's record stands, so more can be added to the Contract.
	*/
	canAddCare: boolean;
	/**
	Where the Client's sign-in stands, which the screen says in its header and in Messages too.
	*/
	invite: {
		firstName?: string;
		signIn: SignInInvite;
		/**
		Why a Contract cannot reach this Client yet, if it cannot.
		*/
		block?: string;
		draftBlock?: string;
		canReach: boolean;
	};
	inviteControl: Snippet;
	inviteRefusal: Snippet;
	blockedAddress: Snippet;
	inviteResult: Snippet;
	loadFailure: Snippet<[string, () => void]>;
}
