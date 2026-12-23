import type { Message } from '#lib/components/organisms/MessageThread.types.js';
import { jsonResponse } from '#lib/testResponse.js';
import type { MessagesScreen } from '../routes/practices/[practiceId]/engagements/[engagementId]/messagesSection.svelte.js';
import { session } from '../routes/practices/[practiceId]/engagements/[engagementId]/page.fixture.js';

export const messagesPath = '/api/practices/practice-1/engagements/engagement-1/messages';

export function messagesScreen(screen: Partial<MessagesScreen> & Pick<MessagesScreen, 'facts'>): MessagesScreen {
	return {
		session: () => ({ ...session, roles: ['owner'], isContractor: false }),
		reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' }),
		...screen
	};
}

export function threadMessage(number: number, extra: Partial<Message> = {}): Message {
	return {
		messageId: `message-${number}`,
		senderType: 'client',
		senderId: 'client-1',
		senderName: 'Camille Boyd',
		body: `Thread message ${number}`,
		createdAt: `2026-10-${String(10 + number)}T15:00:00Z`,
		...extra
	};
}

export const fromStaff = (number: number) =>
	threadMessage(number, { senderType: 'staff', senderId: 'staff-1', senderName: 'Priya Raman' });

/**
A page of the thread as the BFF answers it, newest first; `messages` as they read, oldest first.
*/
export function threadResponse(messages: Message[], nextCursor?: string) {
	return jsonResponse({ items: messages.toReversed(), nextCursor, hasMore: nextCursor !== undefined });
}
