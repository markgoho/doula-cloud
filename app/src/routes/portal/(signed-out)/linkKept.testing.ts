import type { Component } from 'svelte';
import { page as testPage } from 'vitest/browser';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { isLinkKept, keepLink } from '#lib/emailedLink.testing.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

const WARNING = 'Continuing signs you out of your Practice in this browser.';

/**
Opens Page from the link at url, kept in the tab, and presses Continue once.
*/
export async function continueWith(Page: Component, url: string, answer: () => Promise<Response>): Promise<void> {
	keepLink(url);
	vi.stubGlobal('fetch', vi.fn(answer));
	await render(Page, {});
	await testPage.getByRole('button', { name: 'Continue' }).click();
}

/**
Draws Page from a link that lost part of its address, and reads what it says.
*/
export async function expectLinkNotComplete(Page: Component): Promise<void> {
	await render(Page, {});
	await expect.element(testPage.getByRole('alert')).toHaveTextContent("This link isn't complete.");
}

/**
The cases both Continue pages share: when the tab drops the link's token and
when it keeps it (#4169). `spent` is the body that answers a spent link.
*/
export function itKeepsTheLinkUntilSpent(Page: Component, url: string, spent: object): void {
	it('drops the token once it is spent, even when the session read then fails', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ code: 'INTERNAL', message: 'boom' }, 500));
		await continueWith(Page, url, async () => jsonResponse(spent));

		await expect.element(testPage.getByText(/problem with the service/)).toBeVisible();
		expect(isLinkKept(url)).toBe(false);
	});

	it('drops the token when the link is refused', async () => {
		await continueWith(Page, url, async () => jsonResponse({ code: 'LINK_UNUSABLE', message: 'used' }, 400));

		await expect.element(testPage.getByText('This link has expired or was already used.')).toBeVisible();
		expect(isLinkKept(url)).toBe(false);
	});

	it.each([
		['a server failure', async () => jsonResponse({ code: 'INTERNAL', message: 'boom' }, 500), /problem with the service/],
		['a lost connection', () => Promise.reject(new TypeError('offline')), CONNECTION_PROBLEM],
		['a warning to confirm', async () => jsonResponse({ code: 'SESSION_EVICTION_UNCONFIRMED', message: WARNING }, 409), WARNING]
	])('keeps the token after %s', async (_, answer, text) => {
		await continueWith(Page, url, answer);

		await expect.element(testPage.getByText(text)).toBeVisible();
		expect(isLinkKept(url)).toBe(true);
	});
}
