import { expect, type Page } from '@playwright/test';

// A record's sections other than its page are panes (ADR-0077, #3540): a spec
// that acts in one opens it from a panel's row, which moves focus to its
// heading. A panel that is folded is opened first. A section on the page
// itself (Messages, On call, Activity) has no row, so its address is followed.
export async function openSection(page: Page, name: string) {
	const id = name
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
	const panels = page.locator('.record-panels');
	await expect(panels.locator('details, nav').first()).toBeVisible();
	const row = panels.locator(`a[href="#${id}"]`);
	const back = page.locator('.split-back a');
	if ((await back.count()) > 0 && !(await row.first().isVisible())) {
		await back.click();
		await expect(panels.locator('details').first()).toBeVisible();
	}
	if ((await row.count()) > 0) {
		await expect(async () => {
			if (!(await row.isVisible())) await row.locator('xpath=ancestor::details/summary').click({ timeout: 2000 });
			await row.click({ timeout: 2000 });
		}).toPass();
	} else await page.evaluate((hash) => (location.hash = hash), id);
	await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeFocused();
}
