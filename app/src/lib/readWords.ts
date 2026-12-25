import { ClientReadError } from './clientDetail.js';
import { CONNECTION_PROBLEM } from './formErrors.js';

export const PAGE_UNREAD_WORDS = "We couldn't load this page.";

/**
A failed read's words where no "Try again" button stands beside them: the one act left is to reload.
*/
export function orReload(message: string): string {
	return /^We couldn't load [^.]+\.$/.test(message) ? `${message} Reload the page to try again.` : message;
}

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
	if (isOffline(error)) return CONNECTION_PROBLEM;
	if (error instanceof ClientReadError && error.status >= 500) return PAGE_UNREAD_WORDS;
	if (error instanceof Error && !isRawBody(error.message)) return error.message;
	return PAGE_UNREAD_WORDS;
}
