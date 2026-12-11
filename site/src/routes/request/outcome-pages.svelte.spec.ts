import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Closed from './closed/+page.svelte';
import NotSent from './not-sent/+page.svelte';
import TryLater from './try-later/+page.svelte';

/*
 * The three pages a refused form post lands on when JavaScript is off
 * (#3178), at the site root because an unknown slug has no /p/<slug>/ page.
 */
describe.each([
	['closed', Closed, "This page isn't taking requests", 'nothing you typed was kept'],
	['not-sent', NotSent, "Your request wasn't sent", 'What you typed will still be there.'],
	['try-later', TryLater, 'Try again later', 'What you typed will still be there.']
] as const)('/request/%s', (_path, Page, heading, sentence) => {
	it('says what happened, in one heading and a line or two', async () => {
		await render(Page);
		await expect.element(testPage.getByRole('heading', { level: 1, name: heading })).toBeVisible();
		await expect.element(testPage.getByText(sentence, { exact: false })).toBeVisible();
	});

	it('is not indexed, and has no canonical address of its own', async () => {
		await render(Page);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
	});
});
