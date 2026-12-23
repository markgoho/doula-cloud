import type { Snippet } from 'svelte';
import type { AgreedFee } from '#lib/engagementDetail.js';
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
		| 'feeRows'
		| 'isEarlierPdf'
		| 'kind'
		| 'ratesError'
		| 'isRateMissing'
		| 'canCreate'
		| 'load'
		| 'create'
		| 'openForm'
		| 'cancelForm'
		| 'changeValue'
		| 'save'
		| 'send'
		| 'remind'
		| 'voidContract'
		| 'requestVoid'
		| 'declineVoidRequest'
		| 'downloadSignedPdf'
	>;
	session: PageData['session'];
	reference: { practiceId: string; engagementId: string };
	clientName: string;
	yourFee?: AgreedFee;
	/**
	Where the Client's sign-in stands, which the screen says in its header and in Messages too.
	*/
	invite: {
		firstName?: string;
		/**
		Why a Contract cannot reach this Client yet, if it cannot.
		*/
		block?: string;
		draftBlock?: string;
		hasNeverInvited: boolean;
		hasEmail: boolean;
		isRefused: boolean;
		canReach: boolean;
	};
	inviteControl: Snippet;
	inviteRefusal: Snippet;
	inviteResult: Snippet;
	loadFailure: Snippet<[string, () => void]>;
}
