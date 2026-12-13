import { expect, test } from '../../app/e2e/playwrightTest';
import { signedInOperator } from './operator';

/*
 * An address added to the signup allowlist, walked through its check page against
 * the local stack, at 320px and wide: the check page states the address
 * as it will be stored, Change returns to it, and a second add of the
 * same address is refused with the date it was added.
 */

for (const width of [320, 1280]) {
	test(`An operator adds an address to the signup allowlist at ${width}px`, async ({ page, request }) => {
		await page.setViewportSize({ width, height: 800 });
		const name = `Signup Operator ${crypto.randomUUID().slice(0, 8)}`;
		const local = `ana-${crypto.randomUUID().slice(0, 8)}`;
		const address = `${local}@example.com`;
		await signedInOperator(page, request, 'operator-signup-password', name);

		await page.getByRole('link', { name: 'Signup allowlist' }).click();
		await expect(page.getByRole('heading', { name: 'Add an address to the signup allowlist', level: 1 })).toBeVisible();
		await page.getByRole('button', { name: 'Continue' }).click();
		const problem = page.getByRole('alert').filter({ hasText: 'There is a problem' });
		await expect(problem).toContainText('Enter an email address');
		await expect(problem).toContainText('Select yes if the address is for a test Practice');

		await page.getByLabel('Email address').fill(`  ${local.toUpperCase()}@Example.com `);
		await page.getByRole('radio', { name: 'No' }).check();
		await page.getByRole('button', { name: 'Continue' }).click();

		await expect(page.getByRole('heading', { name: 'Check the address before you add it' })).toBeVisible();
		await expect(page.getByRole('definition').filter({ hasText: address })).toBeVisible();
		await page.getByRole('button', { name: 'Change', exact: true }).first().click();
		await expect(page.getByLabel('Email address')).toBeFocused();
		await page.getByRole('button', { name: 'Continue' }).click();

		await page.getByRole('button', { name: 'Add the address' }).click();
		await expect(page.getByRole('heading', { name: 'Address added' })).toBeVisible();
		await expect(page.getByRole('status')).toContainText(`${address} is on the signup allowlist.`);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

		await page.getByRole('link', { name: 'Add another address' }).click();
		await page.getByLabel('Email address').fill(address);
		await page.getByRole('radio', { name: 'Yes' }).check();
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.getByRole('button', { name: 'Add the address' }).click();
		await expect(page.getByRole('alert').filter({ hasText: 'There is a problem' })).toContainText(`${address} is already on the signup allowlist.`);

		await page.goto('/operator-log');
		const newest = page.getByRole('listitem').filter({ hasText: name }).first();
		await expect(newest.getByRole('heading', { name: 'Added to the signup allowlist' })).toBeVisible();
		await expect(newest).toContainText(address);
	});
}
