import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PrivacyPolicy20261217 from './PrivacyPolicy20261217.svelte';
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
		'It holds only the clients that person is assigned to. The app cannot open the copy once they sign out or their session expires.'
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
