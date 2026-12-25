import type { Snippet } from 'svelte';
import type { SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
import type { Stamp } from '#lib/stamp.js';
import type { ContractReminder, RemindWithheld, VoidRequestSummary } from '#lib/contract.js';

export const PREVIOUS_CONTRACT_PDF_NOTICE =
	'This PDF is from an earlier Contract for this care that was signed and later voided.';

/** What a void costs, said before the button and again in the
 * confirmation (#2004). */
export const VOID_CONSEQUENCE =
	'Voiding ends this Contract for good. Nothing more can be invoiced under it. An Invoice already sent stays owed until it is paid, or until an Owner or Admin writes it off. A new Contract starts again from a Draft.';

/**
What a void costs where the Contract has open Invoices, which are listed with it (#4433).
*/
export const VOID_CONSEQUENCE_WITH_INVOICES =
	'This ends the Contract for good. Nothing more can be invoiced under it.';

/**
What taking a sent Contract back does, said before it is done (#4718).
*/
export const TAKE_BACK_CONSEQUENCE = 'It becomes a draft you can change and send again. The Client is emailed that it was taken back.';

export interface Properties {
	/**
	Why a reminder is not offered, said in words in its place (#2981). "emailed_today" and "reminded_today" are said with canRemindOn's day.
	*/
	remindWithheld?: RemindWithheld;
	/**
	The latest send after the first, who asked, and whether its mail is on its way, sent or never arrived (#2951, #2978), absent until there has been one.
	*/
	reminded?: ContractReminder;
	/**
	The Practice-zone day a reminder can next go, said in words while "Send a reminder" is not offered (#2978).
	*/
	canRemindOn?: string;
	/**
	Emails the Client the signing link again. A refusal it throws is shown here.
	*/
	onRemind?: () => Promise<void>;
	/**
	When the Client first opened it; said only of a Sent Contract.
	*/
	openedAt?: string;
	/**
	When it was first sent and by whom (#2104), absent for a Draft.
	*/
	sent?: Stamp;
	/**
	When it was drafted and by whom, the person left out where who drafted it was never recorded.
	*/
	drafted?: Pick<Stamp, 'at'> & Partial<Pick<Stamp, 'by'>>;
	/**
	When it was signed and the name typed to sign it (#2104).
	*/
	signed?: Stamp;
	/**
	When it was voided and by whom, the person left out where nobody is on record (#4462).
	*/
	voided?: Pick<Stamp, 'at'> & Partial<Pick<Stamp, 'by'>>;
	/**
	Whether the Client's erasure voided it, which no Staff member did.
	*/
	isVoidedByErasure?: boolean;
	/**
	The Client, whose signature the Sent Contract waits on.
	*/
	clientName: string;
	/**
	A Draft's own acts, in the row of acts: Send, Change the Draft.
	*/
	acts?: Snippet;
	/**
	The Contract's text, opened under the row by the Button labeled textLabel.
	*/
	text?: Snippet;
	textLabel?: string;
	status: string;
	/**
	The Practice's zone, which reads every time shown.
	*/
	timeZone: string;
	/**
	What the Contract charges, absent for a reader who may not see it (ADR-0008).
	*/
	price?: string;
	priceLabel?: string;
	/**
	What else the Contract states, under the price.
	*/
	rows?: SummaryListRow[];
	hasSignedPdf: boolean;
	amountChangedAt?: string;
	voidRequests?: VoidRequestSummary[];
	/**
	The signed-in Staff member, so a request she made reads "You asked" (#2958).
	*/
	viewerId?: string;
	/**
	Turns a Sent Contract back into a Draft (#4718), present for an Owner or an Admin. A refusal it throws is shown here.
	*/
	onTakeBack?: () => Promise<void>;
	onVoid?: () => Promise<void>;
	/**
	The page that voids it with its open Invoices, in place of the confirm here (#4433); absent where none is open.
	*/
	voidHref?: string;
	onDownloadPdf?: () => Promise<void>;
	onRequestVoid?: (reason: string) => Promise<void>;
	onDeclineVoidRequest?: (requestId: string, reason: string) => Promise<void>;
}
