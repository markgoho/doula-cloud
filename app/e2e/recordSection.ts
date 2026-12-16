import { expect, type Page } from '@playwright/test';

// A record's sections other than its page are panes (ADR-0077, #3540): a spec
// that acts in one opens it from the card, which moves focus to its heading.
// A section on the page itself (Messages, On call, Activity) has no card row,
// so its address is followed.
export async function openSection(page: Page, name: string) {
	const id = name
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
	const card = page.getByRole('complementary', { name: 'Facts' });
	await expect(card.getByRole('link').first()).toBeVisible();
	const row = card.locator(`a[href="#${id}"]`);
	if ((await row.count()) > 0) {
		await expect(async () => {
			if (!(await row.isVisible())) await card.locator('details:not([open]) > summary').click({ timeout: 2000 });
			await row.click({ timeout: 2000 });
		}).toPass();
	} else await page.evaluate((hash) => (location.hash = hash), id);
	await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeFocused();
}
