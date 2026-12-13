import { expect, test } from '../../app/e2e/playwrightTest';
import { seedPracticeWithStaff } from '../../app/e2e/stack';
import { signedInOperator } from './operator';

/*
 * A Practice marked for testing, and unmarked, through its check page
 * against the local stack, at 320px and wide: each change is in the
 * Operator log under the operator's name.
 */

for (const width of [320, 1280]) {
	test(`An operator marks a Practice for testing and unmarks it at ${width}px`, async ({ page, request }) => {
		await page.setViewportSize({ width, height: 800 });
		const practice = `Proof Practice ${crypto.randomUUID().slice(0, 8)}`;
		const practiceId = seedPracticeWithStaff(practice, 1);
		const name = `Testing Operator ${crypto.randomUUID().slice(0, 8)}`;
		await signedInOperator(page, request, 'operator-testing-password', name);

		await page.goto(`/practices/${practiceId}/for-testing`);
		await expect(page.getByRole('heading', { name: 'Mark this Practice for testing', level: 1 })).toBeVisible();
		await page.getByRole('button', { name: 'Mark for testing' }).click();
		await expect(page.getByRole('heading', { name: 'Practice marked for testing' })).toBeVisible();
		await expect(page.getByRole('status')).toContainText(`${practice} is for testing.`);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

		await page.reload();
		await expect(page.getByRole('heading', { name: 'Unmark this Practice for testing', level: 1 })).toBeVisible();
		await page.getByRole('button', { name: 'Unmark for testing' }).click();
		await expect(page.getByRole('heading', { name: 'Practice unmarked for testing' })).toBeVisible();

		await page.goto('/operator-log');
		const mine = page.getByRole('listitem').filter({ hasText: name });
		await expect(mine.getByRole('heading', { name: 'Marked a Practice for testing', exact: true })).toBeVisible();
		await expect(mine.getByRole('heading', { name: 'Unmarked a Practice for testing', exact: true })).toBeVisible();
	});
}
