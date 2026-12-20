import type { ClientInput } from '#lib/feedback.js';

export interface Properties {
	/** The sender's own email -- the Notice's "will email you at
	 * {email}" (#1502 Q4's table). */
	email: string;
	practiceName?: string;
	roles?: string[];
	/** Posts the send -- the caller's own `sendStaffFeedback` call,
	 * with its `practiceId` already closed over. */
	onSend: (input: ClientInput) => Promise<void>;
}
