import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientReadError } from './clientDetail.js';
import { CONNECTION_PROBLEM } from './formErrors.js';
import { isOffline, PAGE_UNREAD_WORDS, pageReadWords } from './readWords.js';

describe('pageReadWords', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('says the page needs a connection when the request never arrived', () => {
		expect(pageReadWords(new TypeError('Failed to fetch'))).toBe(CONNECTION_PROBLEM);
	});

	it('says the page needs a connection when the browser says it is offline', () => {
		vi.stubGlobal('navigator', { onLine: false });

		expect(isOffline(new Error('500'))).toBe(true);
		expect(pageReadWords(new Error('500'))).toBe(CONNECTION_PROBLEM);
	});

	it('never reads an answer from the service, whatever its status, as no connection', () => {
		vi.stubGlobal('navigator', { onLine: false });

		expect(isOffline(new ClientReadError('{"error":"internal"}', 500))).toBe(false);
		expect(pageReadWords(new ClientReadError('{"error":"internal"}', 500))).toBe(PAGE_UNREAD_WORDS);
	});

	it('keeps the sentence the service wrote for a record that is not there', () => {
		expect(pageReadWords(new ClientReadError("This Client can't be found", 404))).toBe("This Client can't be found");
	});

	it('does not repeat a server fault or a raw body', () => {
		expect(pageReadWords(new ClientReadError('boom', 500))).toBe(PAGE_UNREAD_WORDS);
		expect(pageReadWords(new ClientReadError('{"code":"X"}', 404))).toBe(PAGE_UNREAD_WORDS);
	});

	it('says the page could not be loaded for any other failure, never the failure itself', () => {
		const words = pageReadWords(new Error('{"error":"boom"}'));

		expect(words).toBe(PAGE_UNREAD_WORDS);
		expect(words).not.toContain('boom');
	});
});
