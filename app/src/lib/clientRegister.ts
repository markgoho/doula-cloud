/**
 * The Client register (ADR-0005, GLOSSARY.md's `_Client says_:` lines) as
 * code, not prose a portal screen re-derives on its own. Binding on
 * `routes/portal/**` -- see `clientRegister.usage.spec.ts` for the gate
 * that holds it there. A team word or a raw enum value earns a lookup
 * failure here rather than reaching a Client silently; there is no
 * fallback-to-raw path, unlike a Staff-facing label such as
 * `invoiceStatusLabel` -- ADR-0005's whole premise is that a Client never
 * meets the domain word, so quietly printing one on a status this build
 * has not labeled yet would be the exact defect this module exists to
 * prevent.
 *
 * Decided on #212 (comment threads from #433 and #834): the label is
 * produced here, in the Svelte layer, from this one module; the `portal`
 * API DTO keeps sending the raw enum.
 */

import type { ClientActivityAction, EngagementkindKind } from './bff.generated.js';

import { formatCalendarDay, formatInstant } from './dates.js';

/**
 * Every lookup in this module has the same body: find the fixed wording
 * for a raw value, and refuse rather than fall back when there is none.
 * Written once here (#708 made it the third copy) so the refusal itself
 * -- the thing ADR-0005 actually asks this module to guarantee -- cannot
 * differ between one table and the next.
 *
 * `what` names the vocabulary in the message ("engagement status",
 * "activity action"), which is the only part that ever differed.
 */
function fixedWording(table: Record<string, string>, value: string, what: string): string {
	const wording = table[value];
	if (!wording) throw new Error(`clientRegister: no Client wording for ${what} "${value}"`); // voice:ignore: a developer-facing error, never rendered
	return wording;
}

/** `engagement_status` has three values today (ADR-0015 superseded
 * ADR-0005's four-value set when `postpartum` left the column). One
 * fixed label per value, the same for every Client. */
const ENGAGEMENT_STATUS_LABELS: Record<string, string> = {
	intake: 'Getting started',
	active: 'Ongoing',
	completed: 'Care ended'
};

export function engagementStatusLabel(status: string): string {
	return fixedWording(ENGAGEMENT_STATUS_LABELS, status, 'engagement status');
}

/** `contract_status` (`draft | sent | signed | voided`) had no Client
 * register entry before #212 -- GLOSSARY.md's Contract entry gains one
 * here. `draft` never reaches a Client (a Draft Contract 404s the
 * client-portal read the same way an unsent one does), but it still gets
 * a fixed label rather than being left to throw, in case that ever
 * changes. */
const CONTRACT_STATUS_LABELS: Record<string, string> = {
	draft: 'Being prepared',
	sent: 'Ready for your signature',
	signed: 'Signed',
	voided: 'No longer active'
};

export function contractStatusLabel(status: string): string {
	return fixedWording(CONTRACT_STATUS_LABELS, status, 'contract status');
}

/** The terminal notice a voided Contract carries for a Client (NH-G5) --
 * fixed wording naming the Practice, never the Staff `ContractStatus`
 * component's bare "Voided". Deliberately does not claim anything about
 * an Invoice: voiding a Contract (`api/internal/contracts/void.go`)
 * never touches one, so a sentence promising nothing more is owed would
 * be a fact the model does not hold -- exactly what ADR-0005 calls a lie
 * the first test run would have to assert. */
export function contractVoidedNotice(practiceName: string): string {
	return `${practiceName} ended this contract.`;
}

/** What she reads where the signing form stood, once she has signed
 * (#2037): what happens next, and nothing the model does not hold.
 * Signing records the signature the Practice's own Contract page reads,
 * and renders the PDF before it answers (`api/internal/contracts/
 * sign.go`), so both halves are true the moment this shows. It claims no
 * message to the Practice: signing sends none. */
/** What the Contract page and the "Your care" card both say before any
 * Contract reaches her (#2007): one sentence, so the two cannot drift. */
export const NO_CONTRACT_MESSAGE = 'No contract has been sent for your care yet.';

/** The consent checkbox on the signing form (`SignContract`). Spelled once
 * so the style-guide pages that show the longest inline label in the app
 * show this one, and cannot drift from it (#2342). The signed Contract PDF
 * quotes it word for word as what she confirmed (`signConsentLine` in
 * `api/internal/contracts/pdf.go`, held to this by a Go test, #2214). */
export const SIGN_CONSENT_LABEL = 'I have read this contract and I am signing it electronically';

/** The checkbox on hours added to a signed contract (#4284), quoted by their
 * own signed PDF (`addedHoursConsentLine` in the BFF). */
export const ADDED_HOURS_CONSENT_LABEL = 'I agree to these hours and this price, and I am signing electronically';

/** The same checkbox where care was added at one price (ADR-0090), quoted by its
 * signed PDF (`addedCareConsentLine` in the BFF). */
export const ADDED_CARE_CONSENT_LABEL = 'I agree to this care and this price, and I am signing electronically';

export const ADDED_HOURS_CHANGED_NOTICE = 'This changed since you opened the page. Read it again before you agree.';

export const NO_ADDED_HOURS_MESSAGE = 'Nothing to agree to.';

/**
Tells her the Practice sees her first open of a Sent Contract.
*/
export function contractOpenedNotice(practiceName: string): string {
	return `${practiceName} can see that you've opened this contract.`;
}

/** The Contract on the page is no longer the one it opened with (#4240).
 * The BFF refuses a signature on the old one in the same words
 * (`MsgContractChanged` in `api/internal/contracts/sign.go`). */
export const CONTRACT_CHANGED_NOTICE = 'This contract changed since you opened it. Read it again before you sign.';

export function contractSignedNotice(practiceName: string): string {
	return `You signed this contract. ${practiceName} can see it is signed, and your copy is ready to download.`;
}

/** The Engagement noun (GLOSSARY.md: "my care", heading form "Your care").
 * `CARE_HEADING` replaces every "Choose an Engagement" heading;
 * `NO_CARE_HEADING` and `NO_CARE_MESSAGE` replace every "You don't have an
 * Engagement yet" heading and paragraph beside it.
 *
 * The two headings are separate because they answer different screens.
 * `CARE_HEADING` names a list of care that exists. A Portal Account with
 * no care at all is a state, not an empty list of one (#1116), and
 * ADR-0021's rule for a screen that reports a state is that the heading
 * says what has happened -- which leaves the paragraph below it free to
 * say what to do next rather than repeating the heading. */
export const CARE_HEADING = 'Your care';
export const LAST_OPENED_LABEL = 'Last opened';
export const NO_CARE_HEADING = "You don't have care set up yet";
export const NO_CARE_MESSAGE = "Ask your doula to set it up. You'll see it here once it's ready.";

/** The second half of the same empty-state instruction (#1116). Two
 * people read `NO_CARE_HEADING`, and only one of them is waiting on a
 * Practice: the other signed in under an address her Practice does not
 * hold, and for her the way out is the sign-out button beside this
 * sentence. Fixed wording, so it lives here beside its twin rather than
 * inline on the one screen that renders it (ADR-0005). */
export const NO_CARE_WRONG_ADDRESS_MESSAGE =
	'If your doula has already set up your care, you may have signed in with a different email address from the one your doula has. Sign out, then sign in with that address.';

/**
 * The one label a Client reads for an Engagement wherever more than one of
 * hers might sit side by side: the portal root's list, and the authenticated
 * chrome's own way back to it (#310). Naming by Practice alone stopped being
 * enough once ADR-0015 let two Engagements share a Practice, so the label
 * also carries when this one began -- GLOSSARY.md's register addition for
 * #310, and the one fact that distinguishes them honestly for every Client,
 * including one whose care ended in loss (unlike a due date or a birth
 * outcome, both staff-only or absent). Deliberately narrow: the input type
 * only has room for what the register allows, so a caller cannot pass a
 * staff-only fact in even by accident.
 */
export interface EngagementLabelInput {
	practiceName: string;
	createdAt: string;
}

export function engagementLabel(engagement: EngagementLabelInput, timeZone: string): string {
	return `${engagement.practiceName}, started ${formatInstant(engagement.createdAt, timeZone)}`;
}

/**
 * The line under a Practice's name where a Client chooses between her
 * Engagements (#3586): the due date she knows, or when the Engagement began
 * where there is none to show. The BFF sends a due date only while no birth
 * outcome is recorded (GLOSSARY.md, Engagement), so after a loss, or any
 * other outcome, this falls to the start date and carries no word of a
 * pregnancy -- the same line for every outcome, so it never tells her the
 * staff-only one. The kind of care leads the line under the same rule
 * (ADR-0015, amended 2026-12-25). `dueDate` is a calendar day and
 * `createdAt` an instant.
 */
export interface EngagementWhenInput extends EngagementLabelInput {
	dueDate?: string;
	kind?: EngagementkindKind;
}

const CARE_KIND_LABELS: Record<EngagementkindKind, string> = {
	birth: 'Birth care',
	postpartum: 'Postpartum care'
};

export function engagementWhen(engagement: EngagementWhenInput, timeZone: string): string {
	const when = engagement.dueDate
		? `due ${formatCalendarDay(engagement.dueDate)}`
		: `started ${formatInstant(engagement.createdAt, timeZone)}`;
	return engagement.kind
		? `${CARE_KIND_LABELS[engagement.kind]}, ${when}`
		: `${when.charAt(0).toUpperCase()}${when.slice(1)}`;
}

/**
 * The Client register's own phrase for one `activity.EngagementAction`
 * (#708). One fixed phrase per action, the same for every Client, in the
 * vocabulary GLOSSARY.md's `_Client says_:` lines already settle -- her
 * care, her visits, her Contract, her Invoice, her payments, her Birth
 * Plan, her login, her notifications.
 *
 * A hand-maintained per-action table, as the staff side's titles in
 * `activityEntry.ts` are too (#3624): the generic humanizer's
 * output is the raw action string with its underscores taken out, which
 * is a domain word, and ADR-0005's premise is that a Client never meets
 * one. What
 * keeps this table from going stale is not a generic fallback but its type:
 * `ClientActivityAction` is written from the Go catalog, so an action added,
 * removed, or left unphrased fails the type check.
 *
 * No phrase names a person: the ledger's own "Who" column already carries
 * the actor (a Client's own name, "Your doula's practice", or "DoulaCloud"), so
 * a phrase naming one would say it twice. A phrase opens with "You" only
 * where the write side admits one actor kind and it is hers -- an
 * acknowledged Birth Plan, her own notification switch, an invitation
 * addressed to her -- never where a Staff member could have done the same
 * act.
 *
 * Keyed by every action a Client can reach: each `EngagementAction` the Go
 * catalog says she reads. The portal reader excludes the rest in SQL.
 */
const CLIENT_ACTIVITY_PHRASES = {
	// The Engagement, in the register's own word for it: "my care".
	// `care_phase_changed` is the intake -> active move and only that, so
	// its phrase can say the care started rather than hedge.
	engagement_created: 'Your care was set up.',
	care_phase_changed: 'Your care started.',
	engagement_completed: 'Your care ended.',

	// The Contract entity's own lifecycle. `contract_voided` reads as
	// `voided`'s own fixed label ("No longer active") rather than
	// borrowing `contractVoidedNotice`'s wording, which names the
	// Practice -- a name this row does not carry.
	contract_created: 'Your contract was prepared.',
	contract_sent: 'Your contract was sent to you.',
	contract_taken_back: 'Your contract was taken back to be changed.',
	contract_signed: 'Your contract was signed.',
	contract_voided: 'Your contract is no longer active.',
	contract_hours_added: 'More care was sent to you to agree to.',
	contract_hours_withdrawn: 'The care sent to you to agree to was withdrawn.',
	contract_hours_agreed: 'More care was added to your contract.',

	// Its price. `contract_amount_overridden` (a person chose a different
	// figure) and `contract_amount_repriced` (the Practice's rate card
	// moved underneath it) share one phrase on purpose: the difference
	// between them is the Practice's own bookkeeping, and to a Client both
	// mean her price changed -- the same reasoning GLOSSARY.md's Invoice
	// entry gives for `void` and `uncollectible` sharing "You no longer owe this".
	contract_priced: "Your contract's price was set.",
	contract_amount_overridden: "Your contract's price changed.",
	contract_amount_repriced: "Your contract's price changed.",

	// #971's two workflow acts -- a void request and its refusal -- are
	// deliberately absent, and their absence is not a gap: #1096 put both
	// among the actions kept from her, so the portal reader excludes them
	// in SQL and no such row reaches this table. A phrase for either would
	// fail the type check. `contract_voided` above
	// is the outcome she does read, so her record stays complete.

	// Visits, in her own phrasing. Both of the last two say "updated"
	// rather than naming a direction, because the write side does not hold
	// one: `visit_scheduled` records a scheduled time being set, changed
	// *or cleared* (its diff carries a nullable before and a nullable
	// after), and `visit_notes_edited` records notes written *or
	// re-written*. "Scheduled" or "added" would be false the first time it
	// is not, which is what GLOSSARY.md's Contract entry rules out: a
	// register label never claims a fact the model does not hold.
	//
	// `visit_notes_edited` says notes exist and never what they say:
	// ADR-0006 keeps a Visit's notes staff-only, and a phrase promising her
	// a reading of them would be the same defect from the other side.
	visit_logged: 'A visit was added to your care.',
	visit_scheduled: 'The day or time of a visit was updated.',
	visit_notes_edited: 'Notes on a visit were updated.',
	visit_timing_recorded: "A visit's start and length were recorded.",

	// The list for the next visit (#3934). Either side adds, changes
	// and removes, so none names anybody; the entry's own Who says which.
	visit_list_item_added: 'An item was added to the list for your visit.',
	visit_list_item_changed: 'An item on the list for your visit was changed.',
	visit_list_item_removed: 'An item was removed from the list for your visit.',
	visit_list_item_done: 'An item on the list for your visit is done.',

	support_person_invited: 'You invited someone to see your care.',
	support_person_joined: 'The person you invited can now see your care.',
	support_person_messages_shared: 'The person you invited can now see messages.',
	support_person_messages_stopped: 'The person you invited can no longer see messages.',
	support_person_removed: 'The person you invited was removed.',

	doula_picked: 'You picked a doula.',

	// Her asks for a visit. The last two are the Practice's: a visit added
	// for her request, and a request it closed by a reply or by ending
	// care. Neither says why, so each holds after a loss.
	visit_requested: 'You asked for a visit.',
	visit_request_changed: 'You changed your request for a visit.',
	visit_request_canceled: 'You canceled your request for a visit.',
	visit_request_answered: 'A visit was added for your request.',
	visit_request_closed: 'Your request for a visit was closed.',

	// Her Birth Plan. A Care Plan's start or save (`care_plan_started`,
	// `care_plan_edited`) never reaches her: the portal reader leaves both
	// out, since a Care Plan is never shown in the Client portal
	// (GLOSSARY.md, #2066, #2133).
	birth_plan_started: 'Your birth plan was started.',
	birth_plan_edited: 'Your birth plan was updated.',
	birth_plan_acknowledged: 'You marked your birth plan as read.',

	// Her money. `invoice_voided` and `invoice_written_off` share one
	// phrase for GLOSSARY.md's own stated reason: "Written off" would tell
	// her that her Practice absorbed a loss on her, which is true, unkind,
	// and hers to be spared.
	// "Added to your care", not "sent to you": raising an Invoice
	// (payments' own handler) creates the row and records this entry; the
	// email that tells her (#3427) is its own entry, `invoice_notice_sent`,
	// which stays on the Practice's side of the ledger.
	invoice_raised: 'An invoice was added to your care.',
	invoice_paid: 'An invoice was paid.',
	invoice_receipt_downloaded: 'Your payment receipt was downloaded.',
	// #2224. A failed attempt leaves the invoice open, so the second
	// sentence is true: its Pay button is still there. Hannah, Camille and
	// Nadia each chose this line because it says what to do next.
	invoice_payment_failed: "Your payment didn't go through. You can try again.",
	// #2225. Its end is the next line on her history: paid, or did not go
	// through.
	invoice_payment_processing: 'Your payment is on its way.',
	payment_recorded: 'A payment from you was recorded.',
	payment_reversed: 'A payment recorded earlier was reversed.',
	// #1009. "Sent back to you", never "refunded": she hears a refund as a
	// store's word for something going wrong, and nothing went wrong -- a
	// deposit came back because her care ended before it began. Plain
	// about the money and silent on why, the same restraint the voided
	// and written-off phrase below keeps. "Sent", not "returned" (#1410):
	// a card can turn the money away days later, and this line stays above
	// the one that says so, so it claims only what is true either way.
	payment_refunded: 'Money was sent back to you.',
	payment_refund_failed: "Money sent back to you didn't arrive.",
	invoice_voided: 'You no longer owe an invoice.',
	invoice_written_off: 'You no longer owe an invoice.',
	// #3393. Her register's name for a Superbill is "receipt for
	// insurance"; one entry covers her own download and a Staff member's.
	superbill_issued: 'You have a new receipt for insurance.',
	superbill_downloaded: 'Your receipt for insurance was downloaded.',
	// What the Practice paid its Doula (`contractor_fee_paid`,
	// `contractor_fee_payment_reversed`, #2271) never reaches her: the
	// portal reader leaves both out, as the Practice's own books.

	// Her way in. Never "portal": GLOSSARY.md's Portal Account entry says
	// she meets a login and never the term, and no Client-facing copy in
	// this build says "portal" either.
	portal_invite_sent: 'You were invited to sign in.',
	portal_account_provisioned: 'Your account was created.',
	portal_account_linked: 'This care was added to your account.',

	// #303, in the notifications screen's own two words for the control.
	push_notifications_enabled: 'You turned notifications on.',
	push_notifications_disabled: 'You turned notifications off.'
} satisfies Record<ClientActivityAction, string>;

export function clientActivityPhrase(action: string): string {
	return fixedWording(CLIENT_ACTIVITY_PHRASES, action, 'activity action');
}

/** The table's own keys, sorted, for the spec that checks their wording.
 * Exported for that spec alone -- no screen has a reason to enumerate the
 * actions, only to phrase the one row it holds.
 * @knipignore the usage spec enumerates the table through it */
export function clientActivityPhrasedActions(): string[] {
	return Object.keys(CLIENT_ACTIVITY_PHRASES).toSorted((a, b) => a.localeCompare(b));
}

/** `invoice_status` as a Client reads it (#981): one fixed label per
 * value, never conditional on circumstance (ADR-0005). `draft` is absent
 * on purpose -- it never reaches her, so a `draft` here would be a lookup
 * failure rather than a word. `void` and `uncollectible` share a label
 * because they differ only in the Practice's own accounting, and "written
 * off" would narrate her Practice's loss to her. */
const INVOICE_STATUS_LABELS: Record<string, string> = {
	open: 'Not yet paid',
	paid: 'Paid',
	void: 'You no longer owe this',
	uncollectible: 'You no longer owe this'
};

export function clientInvoiceStatusLabel(status: string): string {
	return fixedWording(INVOICE_STATUS_LABELS, status, 'invoice status');
}

/** The day an unpaid Invoice is due (#2836): a fact beside the fixed
 * status label, never a state of its own. No word for the day passing
 * exists in the Client's register (ADR-0038). */
export const DUE_LABEL = 'Due';

/**
The Invoice list's one line under the status: "Due Mar 10, 2027".
*/
export const dueLine = (day: string) => `${DUE_LABEL} ${day}`;

/** The money surface's headings (#981). "Balance" is banned in every form:
 * Credit is the Practice's own platform-billing unit. */
export const INVOICES_HEADING = 'Invoices';
export const OWED_HEADING = 'What you still owe';
export const TOTAL_TO_PAY_LABEL = 'Total to pay';
export const PAID_HEADING = 'What you have paid';
export const NO_LONGER_OWED_HEADING = 'What you no longer owe';
export const RECEIPT_HEADING = 'Receipt for insurance';
export const RECEIPT_LINE = 'Send this to your insurer, or to your HSA or FSA. The insurer decides whether to pay you back.';
export const RECEIPT_OUT_OF_DATE_LINE = 'Your receipt is out of date because of a refund or a changed payment. Ask your doula for a new one.';
export const RECEIPT_DOWNLOAD_FAILED = "We couldn't download your receipt. Try again.";

export const PAYMENT_RECEIPT_DOWNLOAD_LABEL = 'Download receipt (PDF)';
export const PAYMENT_RECEIPT_DOWNLOAD_FAILED = "We couldn't download your payment receipt. Try again.";

/** The three empty-state sentences (#982): each states the product's own
 * record and nothing about anyone's conduct. */
export const ALL_INVOICES_PAID_MESSAGE = 'You have paid every invoice for this care.';
export const NO_INVOICES_MESSAGE = 'No invoices yet.';
export const NO_PAYMENTS_MESSAGE = 'No payments yet.';

/** Money that went back to her (#1009, ruled on #333). Never "refunded":
 * she hears a store's word for something going wrong. `money` arrives
 * already formatted. */
export function paidAndReturnedLabel(money: string): string {
	return `Paid — ${money} returned to you`;
}

export function returnedToYouSentence(money: string): string {
	return `${money} of it was returned to you.`;
}

/** What stands where a pay button would be on the by-hand rail (#983):
 * nothing to click, and the one thing she can act on. */
export function byHandPaymentNotice(practiceName: string, reference: string): string {
	return `Pay ${practiceName} directly, and mention invoice ${reference}.`;
}

/** What stands where a pay button would be when the Practice cannot take a
 * card yet (#2039): a fact about the Practice and what she can do, never
 * an error, by #2002's rule for a setup absence (govuk-alignment.md's
 * rule-5 row). The Practice is named for the way out, not "them": the
 * brief's Voice rule allows no third-person pronoun. */
export function cardPaymentsNotSetUpNotice(practiceName: string): string {
	return `Online payment isn't set up yet. Contact ${practiceName} to pay another way.`;
}

/** The primary action on a payable Invoice (#983): the figure is in the
 * label, never a bare "Pay". `amount` arrives already formatted. */
export function payButtonLabel(amount: string): string {
	return `Pay ${amount}`;
}

/** What she reads once her payment has been sent (#1020). It claims only
 * what the product holds: the label stays "Not yet paid" until Stripe's
 * `payment_intent.succeeded` arrives, so this says the payment was sent and that the
 * Invoice will change, and never that it is paid. */
export const PAYMENT_SENT_MESSAGE = 'Your payment was sent. This invoice will show as Paid once it is confirmed.';

/** An open Invoice's status while her payment settles (#2225). Not a
 * value of `invoice_status`: Stripe keeps the Invoice open, so this is
 * the BFF's `paymentProcessing` fact read beside it. */
export const PAYMENT_ON_ITS_WAY_LABEL = 'Payment on its way';

/** What she reads after a payment that takes days to clear, and on the
 * Invoice while it does (#2225). The time is Stripe's for a US bank
 * debit (ACH Direct Debit, standard settlement: up to 4 business days),
 * and never a date the model does not hold. */
export const PAYMENT_ON_ITS_WAY_MESSAGE =
	'Your payment is on its way. A bank payment usually takes up to 4 business days to clear. This invoice will show as Paid then.';

/** What she reads when a payment she tried did not go through (#1020,
 * #2225): after a decline with no message of Stripe's own, and on her
 * return from a payment method that left the page and did not finish. */
export const PAYMENT_NOT_THROUGH_MESSAGE = "Your payment didn't go through. Try again.";

/** What she reads above the pay form when her bank payment, which was on
 * its way, bounced afterward (#3446). Nothing was taken, and she can pay
 * again. */
export const BANK_PAYMENT_BOUNCED_MESSAGE = "Your last payment didn't go through, and nothing was taken. You can pay again.";
