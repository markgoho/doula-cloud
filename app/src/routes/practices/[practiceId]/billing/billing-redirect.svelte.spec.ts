import { page as testPage } from 'vitest/browser';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';

it('says Credits is opening for the instant before the redirect lands', async () => {
	await render(Page, {});

	await expect.element(testPage.getByRole('heading', { name: 'Credits', level: 1 })).toBeVisible();
});
