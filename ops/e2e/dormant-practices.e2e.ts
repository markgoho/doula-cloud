import { expect, test } from '../../app/e2e/playwrightTest';
import { seedDormantPractice, seedPracticeWithStaff } from '../../app/e2e/stack';
import { signedInOperator, openSection } from './operator';

/*
 * The dormant-Practices list read against the local stack: a Practice
 * holding Credits that nobody has used in three years is on it, and one
 * holding none is not. The page fits a 320px screen.
 */

test('An operator reads the dormant-Practices list', async ({ page, request }) => {
	const suffix = crypto.randomUUID().slice(0, 8);
	const dormant = `Quiet Hills Doulas ${suffix}`;
	const empty = `No Credits Doulas ${suffix}`;
	seedDormantPractice(dormant);
	seedPracticeWithStaff(empty, 1);
	await signedInOperator(page, request, 'operator-dormant-password', 'Dormant Operator');

	await openSection(page, 'Practices');
	await page.getByRole('link', { name: 'Dormant', exact: true }).click();

	await expect(page).toHaveURL('/practices?show=dormant');
	const practice = page.getByRole('link', { name: new RegExp(`^${dormant}`) });
	await expect(practice).toContainText('3 Credits');
	await expect(practice).toContainText('Last contact: ');
	await expect(page.getByRole('link', { name: new RegExp(`^${empty}`) })).toHaveCount(0);

	await practice.click();

	await expect(page.getByRole('heading', { name: dormant, level: 1 })).toBeVisible();
	await expect(page.getByText(/^Last contact: /)).toBeVisible();

	await page.setViewportSize({ width: 320, height: 640 });

	await expect(page.getByRole('heading', { name: dormant, level: 1 })).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
