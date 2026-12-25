import type { ClientInput, Kind } from '#lib/feedback.js';

export interface Properties {
	/**
	 * Unread where `fixedKind` is given.
	 */
	legend?: string;
	errorKind?: string;
	/**
	 * The kind, where the form asks one question of its own and so the radio
	 * group has nothing to ask (the first Overview's question).
	 */
	fixedKind?: Kind;
	/**
	 * The refusal of an empty answer, where the form has nothing else to send.
	 */
	errorText?: string;
	textLabel: string;
	textHint: string;
	destination: string;
	detailsSummary: string;
	/**
	 * The one line #1502 Q4's disclosure lists that this form cannot
	 * build on its own -- "your role and Practice" -- since role is a
	 * Staff/Portal-specific concept this shell-neutral organism has no
	 * session to read. Omitted from the list entirely where undefined
	 * (`/account`, which sits outside every Practice), rather than
	 * printed with nothing to say.
	 */
	roleAndPractice?: string;
	/**
	Which form this is, for `keepsTyped`; left out where nothing typed is kept on the device.
	*/
	keeps?: string;
	submitLabel?: string;
	/**
	 * `secondary` where the screen has another act that comes first.
	 */
	submitVariant?: 'primary' | 'secondary';
	/**
	 * Posts the send. Throws (a `RefusalError`, matching
	 * `RefundPaymentForm.onConfirm`'s own contract) to report a refusal;
	 * the drafted text stays in the form either way, and the caller
	 * never sees this reject for a missing kind -- that is refused here,
	 * before `onSend` is ever called.
	 */
	onSend: (input: ClientInput) => Promise<void>;
	/**
	 * Called once `onSend` resolves. The caller owns what "sent" means
	 * for its shell -- closing the drawer and announcing a `Notice`, in
	 * both #1527 and #1528 -- so this form only ever reports success and
	 * clears its own draft.
	 */
	onSent: () => void;
}
