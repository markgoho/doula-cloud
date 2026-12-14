import { expect, test } from '../../app/e2e/playwrightTest';
import { seedPracticeWithStaff } from '../../app/e2e/stack';
import { signedInOperator } from './operator';

/*
 * A test Practice's Deletion started through its check page against the
 * local stack, at 320px and wide: a Practice not for testing is refused
 * with the way out, and the one for testing goes into its window and is in
 * the Operator log under the operator's name.
 */

for (const width of [320, 1280]) {
	test(`An operator deletes a test Practice at ${width}px`, async ({ page, request }) => {
		await page.setViewportSize({ width, height: 800 });
		const practice = `Walk Leftover ${crypto.randomUUID().slice(0, 8)}`;
		const practiceId = seedPracticeWithStaff(practice, 1);
		const name = `Deleting Operator ${crypto.randomUUID().slice(0, 8)}`;
		await signedInOperator(page, request, 'operator-deleting-password', name);

		await page.goto(`/practices/${practiceId}/deletion`);
		await expect(page.getByRole('heading', { name: 'Delete this test Practice', level: 1 })).toBeVisible();
		await expect(page.getByText('is not for testing, so it cannot be deleted from here')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Delete this Practice' })).toHaveCount(0);

		await page.getByRole('link', { name: 'Mark it for testing' }).click();
		await page.getByRole('button', { name: 'Mark for testing' }).click();
		await expect(page.getByRole('heading', { name: 'Practice marked for testing' })).toBeVisible();

		await page.goto(`/practices/${practiceId}/deletion`);
		await page.getByRole('button', { name: 'Delete this Practice' }).click();
		await expect(page.getByRole('heading', { name: 'Practice set to be deleted' })).toBeVisible();
		await expect(page.getByRole('status')).toContainText(`${practice} is set to be deleted on`);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

		await page.goto(`/practices/${practiceId}/deletion`);
		await expect(page.getByText('is already set to be deleted on')).toBeVisible();

		await page.goto('/operator-log');
		const mine = page.getByRole('listitem').filter({ hasText: name });
		await expect(mine.getByRole('heading', { name: 'Started a Practice’s deletion', exact: true })).toBeVisible();
	});
}
