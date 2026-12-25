import type { Snippet } from 'svelte';
import type { Message as BffMessage } from '#lib/bff.generated.js';

export type Message = BffMessage;


export interface Properties {
	messages: Message[];
	/**
	 * The Practice's zone, which reads every message's sent day and time.
	 */
	timeZone: string;
	/**
	 * A failure to load or download, shown above the thread. A refused
	 * send is the reply row's own.
	 */
	error: string;
	hasMore: boolean;
	isLoadingOlder: boolean;
	/**
	 * Shows earlier Messages. Focus goes to the first Message it adds, so
	 * a keyboard or screen-reader reader carries on from there.
	 */
	onLoadOlder: () => void | Promise<void>;
	/**
	 * Sends one Message. It throws on a refusal -- a `RefusalError`
	 * carrying the BFF's `details` puts each refusal against the control
	 * it names (`body`, `attachment`). It resolves once the Message is
	 * in `messages`.
	 */
	onSend: (body: string, attachment: File | undefined) => Promise<void>;
	onDownloadAttachment: (messageId: string, filename: string) => void;
	/**
	 * Each picture's object URL by message id: absent while it loads, and `''`
	 * where it did not, which leaves the file's name and its download.
	 */
	attachmentPreviewURLs: Record<string, string>;
	/**
	 * The side the reader writes on: its Messages sit at the right,
	 * outlined, and the other side's at the left (#3031). On the Staff
	 * record it is `staff`, every Staff member's side; in the portal it
	 * is `client`.
	 */
	ownSide: Message['senderType'];
	/**
	 * Who is reading the thread (#2023). A message from that side reads
	 * "You" in place of the sender's name; every other message reads its
	 * sender's name alone, never a role. Left out where the reader is
	 * one of several people on the same side, such as a Staff member
	 * among a Practice's Staff, so every message keeps its name.
	 */
	readerSenderType?: Message['senderType'];
	/**
	 * Set when the reader is a person the care is shared with (ADR-0083): of
	 * the Messages on the Client's side, only those with this id are theirs.
	 */
	readerSupportPersonId?: string;
	/**
	 * The label on the control that shows earlier Messages. The portal
	 * keeps "Load older messages"; the record says "Show earlier Messages".
	 */
	earlierLabel?: string;
	/**
	 * The reply field's accessible name and placeholder: "Message Camille"
	 * where the thread is with one Client (#3031).
	 */
	replyLabel?: string;
	/**
	 * Why no message can be sent here, said in place of the reply row
	 * (#2004): on the Staff side, a Client with no portal account cannot
	 * read one. Set, no reply row is offered at all.
	 */
	cannotSendReason?: string;
	/**
	 * What the status says once a Message is away (#2210): that it
	 * was sent, and what happens next for this reader. The portal's
	 * thread names the Practice and says a message is not for
	 * anything urgent (ADR-0002); left out, it says "Message sent.".
	 * Said only after the server has stored the Message, so it is
	 * never shown for a send that did not reach it (ADR-0059: the
	 * portal queues nothing).
	 */
	sentConfirmation?: string;
	/**
	 * Drawn between the newest Message and the reply row, and in view when
	 * the thread lands on its newest: the portal's number for urgent calls
	 * (#3933).
	 */
	aboveReply?: Snippet;
	/**
	 * What the thread says when it holds no Message. The Staff record passes
	 * GLOSSARY's capital ('No Messages yet.'); the portal keeps its own.
	 * Empty, a thread with no Message draws the reply field alone.
	 */
	emptyMessage?: string;
	/**
	 * A count a caller raises to ask for the reply field (#2755): each
	 * rise puts focus in it, as the Engagement record's "Message the
	 * Client" does.
	 */
	composeRequest?: number;
	/**
	 * Scrolls the newest Message into view when the thread first has one.
	 * Off where several threads share one page, as the style guide has.
	 */
	landsOnNewest?: boolean;
	/**
	 * The reply field sticks to the bottom of the screen. Off where other
	 * sections follow the thread on the page, so it sits under the last Message.
	 */
	isDocked?: boolean;
	/**
	 * A circle for the other side's sender beside the name under their
	 * Messages: the portal's, where a Client sees the Doula's face as it
	 * is on every other screen.
	 */
	showsFaces?: boolean;
	/**
	 * Which form this is, for `keepsTyped`; left out where nothing typed is kept on the device.
	 */
	keeps?: string;
}
