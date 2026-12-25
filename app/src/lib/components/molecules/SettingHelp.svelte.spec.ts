import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SettingHelp from './SettingHelp.svelte';

const about = {
	name: 'Credits',
	text: "Credits don't expire.",
	href: 'https://doula.cloud/help/work-alone/settings/credits'
};

describe('SettingHelp', () => {
	it('heads the words with what they are about, and links to the setting in Help', async () => {
		await render(SettingHelp, about);

		await expect.element(page.getByRole('heading', { level: 2, name: 'About Credits' })).toBeVisible();
		await expect.element(page.getByText("Credits don't expire.")).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Read more about Credits (opens in new tab)' }))
			.toHaveAttribute('href', about.href);
	});
});
