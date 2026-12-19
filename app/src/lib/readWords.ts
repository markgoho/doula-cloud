import { ClientReadError } from './clientDetail.js';

export const PAGE_OFFLINE_WORDS = 'This page needs a connection. Check your connection, then try again.';
export const PAGE_UNREAD_WORDS = 'We could not load this page. Try again.';

export function isOffline(error: unknown): boolean {
	if (error instanceof ClientReadError) return false;
	// `navigator?.` throws a ReferenceError where `navigator` is not declared at all.
	// eslint-disable-next-line @typescript-eslint/prefer-optional-chain
	return (typeof navigator !== 'undefined' && navigator.onLine === false) || error instanceof TypeError;
}

export function isRawBody(message: string): boolean {
	return message.startsWith('{') || message.startsWith('[') || message.trim() === '';
}

export function pageReadWords(error: unknown): string {
	if (isOffline(error)) return PAGE_OFFLINE_WORDS;
	if (error instanceof ClientReadError && error.status >= 500) return PAGE_UNREAD_WORDS;
	if (error instanceof Error && !isRawBody(error.message)) return error.message;
	return PAGE_UNREAD_WORDS;
}
