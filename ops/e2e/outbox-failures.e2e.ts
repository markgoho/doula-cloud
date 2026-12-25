import { expect, test } from '../../app/e2e/playwrightTest';
import { seedFailedOutboxRow, seedPracticeWithStaff } from '../../app/e2e/stack';
import { openSection, signedInOperator } from './operator';

for (const width of [320, 1280]) {
	test(`An operator sends a failed outbox row again at ${width}px`, async ({ page, request }) => {
		await page.setViewportSize({ width, height: 800 });
		const rowId = seedFailedOutboxRow(seedPracticeWithStaff(`Failed Row Practice ${crypto.randomUUID().slice(0, 8)}`, 1));
		const name = `Requeuing Operator ${crypto.randomUUID().slice(0, 8)}`;
		await signedInOperator(page, request, 'operator-requeuing-password', name);

		await openSection(page, 'System');
		await page.getByRole('link', { name: 'Failed outbox rows' }).click();
		await expect(page.getByRole('heading', { name: 'Failed outbox rows', level: 1 })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		await page.locator(`a[href$="${rowId}"]`).click();

		await expect(page.getByRole('heading', { name: 'Send this row again', level: 1 })).toBeVisible();
		await page.getByRole('button', { name: 'Send again' }).click();
		await expect(page.getByRole('heading', { name: 'Queued to send again' })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

		await page.getByRole('link', { name: 'Back to failed outbox rows' }).click();
		await expect(page.getByRole('heading', { name: 'Failed outbox rows', level: 1 })).toBeVisible();
		await expect(page.locator(`a[href$="${rowId}"]`)).toHaveCount(0);

		await openSection(page, 'Operator log');
		const mine = page.getByRole('listitem').filter({ hasText: name });
		await expect(mine.getByRole('heading', { name: 'Queued a failed row to send again', exact: true })).toBeVisible();
	});
}
