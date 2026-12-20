import type { ClientInput } from '#lib/feedback.js';

export interface Properties {
	/** The Portal Account's own sign-in address -- the Notice's "will
	 * email you at {email}" (#1502 Q4's table). */
	email: string;
	/** The Practice this screen sits inside, when it sits inside one
	 * (#1528's own AC: absent on a screen with no single Practice). */
	practiceName?: string;
	/** Posts the send -- the host layout's own `sendPortalFeedback`
	 * call, with its `engagementId` already closed over. */
	onSend: (input: ClientInput) => Promise<void>;
}
