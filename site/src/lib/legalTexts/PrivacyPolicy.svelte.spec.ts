import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PrivacyPolicy20261217 from './PrivacyPolicy20261217.svelte';
import PrivacyPolicy20261225 from './PrivacyPolicy20261225.svelte';
import PrivacyPolicy20261226 from './PrivacyPolicy20261226.svelte';
import PrivacyPolicy20270101 from './PrivacyPolicy20270101.svelte';

describe('the Privacy Policy of 2027-01-01 (#1393)', () => {
	const sentences = [
		'We keep it with your practice, to count where practices come from. We do not use it for anything else, and we do not give it to an ad company',
		'Every page of doula.cloud runs a short script of ours that passes the label in a link you arrived by along to the next page and to signup. It stores nothing.',
		'No page runs any other script.',
		'what you have typed, never your password, and the label of the link you arrived by. Both are removed from it when the practice is created.',
		'We do not use it to advertise to anyone',
		'all we count is how many Credits each practice bought and spent, and where practices come from.',
		"the practice's own name and details, with the label of the link it was started from",
		'which opens the copy of their clients kept on their device, described below. Neither is used for anything else, and both end when you sign out or your session expires.',
		'It holds only the clients that person is assigned to. The app cannot open the copy once they sign out or their session expires.',
		'A claim already sent to a payer keeps your name and NPI',
		'A superbill already issued keeps your name, NPI and certification',
		'there is no end date until the payer has finished with the claim.',
		'The 6 years start on the day of your last visit on the claim, the last day the claim was sent or the day it was paid, whichever is latest.',
		'an Owner can delete it, and it stays until an Owner does that.',
		'We keep each entry for 6 years, even if your record is erased or the practice is deleted, and then delete it.',
		'A client never sees it.',
		'and so do your phone number and your picture',
		'We send Stripe the amount, and never your name or what the invoice is for.',
		'is the clearinghouse that carries coverage checks and claims between a practice and a payer',
		'receives an NPI and nothing else',
		'receives only what this list says',
		'it changes nothing until a person at the practice saves it',
		'and when it was last used, until it is disconnected',
		'Only an Owner or an Admin of the practice can connect one',
		"What we send never holds a client's name, contact details, messages or record",
		"At the end of a practice's 30-day deletion window",
		'If an Owner of the practice agreed to our business associate agreement'
	];

	it.each(sentences)('says: %s', async (sentence) => {
		await render(PrivacyPolicy20270101, { effective: '2027-01-01' });

		await expect.element(testPage.getByText(sentence, { exact: false })).toBeVisible();
	});
});

describe('the Privacy Policy of 2026-12-17 (#3178)', () => {
	it.each(["A practice's request page runs a script of ours", 'No other page runs a script.'])(
		'says: %s',
		async (sentence) => {
			await render(PrivacyPolicy20261217, { effective: '2026-12-17' });

			await expect.element(testPage.getByText(sentence, { exact: false })).toBeVisible();
		}
	);
});

describe('what each version says Pirsch counts', () => {
	it.each([
		['2026-12-25', PrivacyPolicy20261225],
		['2026-12-26', PrivacyPolicy20261226],
		['2027-01-01', PrivacyPolicy20270101]
	])('%s: every page, a Practice\'s own two included', async (effective, Text) => {
		await render(Text, { effective });

		await expect.element(testPage.getByText('counts how many people visit each page', { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByText("That includes a practice's own page and its request page.", { exact: false }))
			.toBeVisible();
		await expect.element(testPage.getByText('It never receives what you type.', { exact: false })).toBeVisible();
	});
});

describe('the business tools we use (#4632)', () => {
	it.each([
		['2026-12-26', PrivacyPolicy20261226],
		['2027-01-01', PrivacyPolicy20270101]
	])('%s: what they can handle, and no records about clients', async (effective, Text) => {
		await render(Text, { effective });

		for (const sentence of [
			'We also use everyday business tools, such as email and AI assistants.',
			'We do not put the records a practice keeps about its clients into them.',
			'A company that receives data to run DoulaCloud is added to this list'
		]) {
			await expect.element(testPage.getByText(sentence, { exact: false })).toBeVisible();
		}
	});
});
