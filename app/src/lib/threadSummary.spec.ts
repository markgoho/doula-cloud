import { describe, expect, it } from 'vitest';
import type { Message } from './components/organisms/MessageThread.types.js';
import { firstShownMessage, unansweredSince } from './threadSummary.js';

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
