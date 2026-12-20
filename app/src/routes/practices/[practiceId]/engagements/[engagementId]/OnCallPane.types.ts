import type { Snippet } from 'svelte';
import type { EngagementOnCall } from '#lib/onCall.js';
import type { PageData } from './$types';

export interface Properties {
	session: PageData['session'];
	reference: { practiceId: string; engagementId: string };
	clientName: string;
	clientId: string;
	dueDate?: string;
	/**
	The one line under the Client's name a drawer opened from here repeats.
	*/
	description: string;
	isSolo: boolean;
	onCall: EngagementOnCall | undefined;
	onCallError: string;
	todayInZone: string;
	now: Date;
	isAttachQuestion: boolean;
	putDoulaOnWords: string;
	narrowFrom: Record<string, string>;
	narrowTo: Record<string, string>;
	loadFailure: Snippet<[string, () => void]>;
	loadOnCall: () => Promise<void>;
	loadActivity: () => Promise<void>;
	onPutDoulaOn: (event: MouseEvent) => void;
	onFilled: (message: string) => void | Promise<void>;
	onGiveDueDate?: () => void;
	canGiveDueDate?: boolean;
	isDoulaWanted?: boolean;
}
