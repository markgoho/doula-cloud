import { expect, type Page } from '@playwright/test';

// A part of a Client's page stands behind its tab, or behind its row where the
// page is narrow or the part is a page under Summary (ADR-0089): a spec that
// acts in one opens it from the link a person would press.
export async function openSection(page: Page, name: string) {
	const id = name
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
	await openSectionById(page, id);
}

export async function openSectionById(page: Page, id: string) {
	const record = page.locator('.rp');
	await expect(record.locator('[data-home]').first()).toBeAttached();
	const section = page.locator(`[id="${id}"]`);
	const link = record.locator(`a[href="#${id}"]`).filter({ visible: true }).first();
	if (!(await link.isVisible()) && !(await section.isVisible())) {
		// A page under Summary, read from another part: Summary comes first.
		const summary = record.locator('.split-back a, .rp-tabs a').filter({ visible: true }).first();
		if (await summary.isVisible()) await summary.click();
	}
	if (await link.isVisible()) await link.click();
	else if (!(await section.isVisible())) {
		// A part inside a tab, such as Superbills in Invoices, has no link of its own.
		await page.evaluate((hash) => {
			location.hash = hash;
		}, id);
	}
	await expect(section).toBeVisible();
}
