import { describe, expect, it } from 'vitest';
import type { Message } from './components/organisms/MessageThread.types.js';
import { formatActivityTimestamp, formatScheduledVisit } from './dates.js';
import { answeredText, firstShownMessage, latestMessageText, unansweredSince } from './threadSummary.js';

const WHEN = formatActivityTimestamp('2026-10-24T15:00:00Z', 'America/New_York');

function message(senderType: Message['senderType'], createdAt: string, body = 'Hello'): Message {
	return {
		messageId: createdAt,
		senderType,
		senderId: senderType,
		senderName: senderType === 'client' ? 'Camille Boyd' : 'Priya Raman',
		body,
		createdAt
	};
}

describe('latestMessageText', () => {
	it('quotes the newest message, its sender and its day', () => {
		const thread = [message('staff', '2026-10-20T15:00:00Z'), message('client', '2026-10-24T15:00:00Z', 'Thursday works.')];
		expect(latestMessageText(thread, 'America/New_York')).toBe('“Thursday works.” — Camille Boyd, ' + WHEN);
	});

	it('cuts a long message at a word, with an ellipsis', () => {
		const long = `${'word '.repeat(30)}end`;
		const text = latestMessageText([message('staff', '2026-10-24T15:00:00Z', long)], 'America/New_York')!;
		expect(text).toBe(`“${'word '.repeat(15)}word…” — Priya Raman, ${WHEN}`);
	});

	it('cuts a long message with no space where it must', () => {
		const text = latestMessageText([message('staff', '2026-10-24T15:00:00Z', 'x'.repeat(100))], 'America/New_York')!;
		expect(text).toBe(`“${'x'.repeat(80)}…” — Priya Raman, ${WHEN}`);
	});

	it('names a file sent with no words', () => {
		const file = { ...message('client', '2026-10-24T15:00:00Z', ''), attachmentFilename: 'scan.pdf' };
		expect(latestMessageText([file], 'America/New_York')).toBe('scan.pdf — Camille Boyd, ' + WHEN);
	});

	it('reads nothing for an empty thread', () => {
		expect(latestMessageText([], 'America/New_York')).toBeUndefined();
	});
});

describe('unansweredSince', () => {
	it('is the first of the Client messages after the last Staff one', () => {
		const thread = [
			message('client', '2026-10-18T15:00:00Z'),
			message('staff', '2026-10-20T15:00:00Z'),
			message('client', '2026-10-22T15:00:00Z'),
			message('client', '2026-10-24T15:00:00Z')
		];
		expect(unansweredSince(thread)).toBe('2026-10-22T15:00:00Z');
	});

	it('is nothing once Staff has answered, or with no messages', () => {
		const answered = [message('client', '2026-10-22T15:00:00Z'), message('staff', '2026-10-24T15:00:00Z')];
		expect(unansweredSince(answered)).toBeUndefined();
		expect(unansweredSince([])).toBeUndefined();
	});
});

describe('answeredText', () => {
	const WHEN_SAID = formatScheduledVisit('2026-10-24T15:00:00Z', 'America/New_York');

	it('says "You answered" when the newest Message is the reader’s own', () => {
		const thread = [message('client', '2026-10-22T15:00:00Z'), message('staff', '2026-10-24T15:00:00Z')];
		expect(answeredText(thread, 'staff', 'America/New_York')).toBe(`You answered ${WHEN_SAID}.`);
	});

	it('names a colleague who answered', () => {
		const thread = [message('client', '2026-10-22T15:00:00Z'), message('staff', '2026-10-24T15:00:00Z')];
		expect(answeredText(thread, 'someone-else', 'America/New_York')).toBe(`Priya Raman answered ${WHEN_SAID}.`);
	});

	it('is nothing while the Client wrote last, or with no Messages', () => {
		expect(answeredText([message('client', '2026-10-24T15:00:00Z')], 'staff', 'America/New_York')).toBeUndefined();
		expect(answeredText([], 'staff', 'America/New_York')).toBeUndefined();
	});
});

describe('firstShownMessage', () => {
	const thread = [
		message('staff', '2026-10-20T15:00:00Z'),
		message('client', '2026-10-21T15:00:00Z'),
		message('client', '2026-10-22T15:00:00Z'),
		message('staff', '2026-10-23T15:00:00Z'),
		message('client', '2026-10-24T15:00:00Z')
	];

	it('starts at the last Staff message, so the Client’s are read with what they answer', () => {
		expect(firstShownMessage(thread, 2)?.messageId).toBe('2026-10-23T15:00:00Z');
	});

	it('reaches back to the minimum when the last Staff message is too near the end', () => {
		expect(firstShownMessage(thread, 3)?.messageId).toBe('2026-10-22T15:00:00Z');
	});

	it('starts a thread no Staff member wrote in at its first message', () => {
		const clientOnly = [message('client', '2026-10-21T15:00:00Z'), message('client', '2026-10-22T15:00:00Z')];
		expect(firstShownMessage(clientOnly, 3)?.messageId).toBe('2026-10-21T15:00:00Z');
		expect(firstShownMessage([], 3)).toBeUndefined();
	});
});
