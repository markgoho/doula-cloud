import type { Snippet } from 'svelte';
import type { MessagesSection } from './messagesSection.svelte.js';

export interface Properties {
	section: Pick<
		MessagesSection,
		| 'hasSettled'
		| 'error'
		| 'isShown'
		| 'isOutOfDate'
		| 'isEmpty'
		| 'messages'
		| 'threadError'
		| 'isLoadingOlder'
		| 'attachmentPreviewURLs'
		| 'composeRequest'
		| 'load'
		| 'showEarlier'
		| 'send'
		| 'download'
	>;
	timeZone: string;
	clientName: string;
	/**
	Why a Message cannot reach this Client, if it cannot, and the way out the screen offers.
	*/
	invite: {
		block?: string;
		hasNeverInvited: boolean;
		hasEmail: boolean;
		label: string;
		send: () => void;
	};
	inviteControl: Snippet;
	inviteRefusal: Snippet;
	inviteResult: Snippet;
	loadFailure: Snippet<[string, () => void]>;
}
