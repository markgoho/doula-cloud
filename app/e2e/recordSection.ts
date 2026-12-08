import { expect, type Page } from '@playwright/test';

// The Engagement record shows one section at a time (#3022): a spec that acts
// in a section other than the phase's first opens it by its line in the list,
// which moves focus to the section's heading.
export async function openSection(page: Page, name: string) {
	const id = name
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
	await page.getByRole('navigation').locator(`a[href="#${id}"]`).click();
	await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeFocused();
}
