import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SettingHelp from './SettingHelp.svelte';

const panel = vi.hoisted(() => ({ isIn: false }));
vi.mock('#lib/panelContext.js', () => ({ isInPanel: () => panel.isIn }));

describe('SettingHelp', () => {
	it('heads the words with what they are about, and draws no link without a Help page', async () => {
		await render(SettingHelp, { name: 'Credits', text: "Credits don't expire." });

		await expect.element(page.getByRole('heading', { level: 2, name: 'About Credits' })).toBeVisible();
		await expect.element(page.getByText("Credits don't expire.")).toBeVisible();
		await expect.element(page.getByRole('link')).not.toBeInTheDocument();
	});

	it('links to the Help page it is given', async () => {
		await render(SettingHelp, {
			name: 'Credits',
			text: "Credits don't expire.",
			href: 'https://doula.cloud/help/settings#credits'
		});

		await expect
			.element(page.getByRole('link', { name: /Read more about Credits/ }))
			.toHaveAttribute('href', 'https://doula.cloud/help/settings#credits');
	});

	it('heads it one level down inside the settings panel', async () => {
		panel.isIn = true;
		await render(SettingHelp, { name: 'Credits', text: "Credits don't expire." });

		await expect.element(page.getByRole('heading', { level: 3, name: 'About Credits' })).toBeVisible();
	});
});
