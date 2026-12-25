import type { ClientInput } from '#lib/feedback.js';

export interface Properties {
	/**
	The sender's own email -- the Notice's "will email you at {email}".
	*/
	email: string;
	drawerHeading: string;
	introText: string;
	destination: string;
	/**
	Who replies, in the Notice's sentence: "the DoulaCloud team".
	*/
	sentBy: string;
	/**
	The line in the disclosure naming the sender's role and Practice.
	*/
	roleAndPractice?: string;
	/**
	Which form this is, for `keepsTyped`; left out where nothing typed is kept on the device.
	*/
	keeps?: string;
	onSend: (input: ClientInput) => Promise<void>;
}
