/*
 * The two facts the Staff Engagement page's Messages section reads ahead
 * of the thread (#2104), derived from the thread the page already holds
 * (newest last, the order MessageThread draws it in).
 */
import type { Message } from './components/organisms/MessageThread.types.js';

/**
 * Where the record's thread starts (#3031): the last message a Staff member
 * sent, so the Client's are read with what they answer, and never later than
 * `minimum` messages from the end. A thread no Staff member has written in
 * starts at its first message.
 */
export function firstShownMessage(messages: readonly Message[], minimum: number): Message | undefined {
	const lastStaff = messages.findLastIndex((message) => message.senderType === 'staff');
	return messages[Math.max(0, Math.min(lastStaff, messages.length - minimum))];
}

/**
 * Unanswered (GLOSSARY.md): the newest message is the Client's, and no
 * Staff message follows it. Answers the instant the run of unanswered
 * Client messages began -- the first one after the last Staff message --
 * or undefined when the thread is answered or empty. Only the messages
 * the page has loaded are read, so a run longer than the first page
 * reports the oldest loaded one.
 */
export function unansweredSince(messages: readonly Message[]): string | undefined {
	let since: string | undefined;
	for (const message of messages.toReversed()) {
		if (message.senderType !== 'client') break;
		since = message.createdAt;
	}
	return since;
}
