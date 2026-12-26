import { expect, test } from '../../app/e2e/playwrightTest';
import { STUB_TOTP_CODE } from '../../app/e2e/totpStub';
import { openOwnPage, signedInOperator } from './operator';

/*
 * A key for the Claude connector made with a fresh code, used, and turned
 * off, against the local stack at 320px and wide.
 */

const password = 'operator-connector-password';

for (const width of [320, 1280]) {
	test(`An operator makes a connector key, sees it used and turns it off at ${width}px`, async ({ page, request }) => {
		await page.setViewportSize({ width, height: 800 });
		const fits = async (heading: string | RegExp) => {
			await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		};
		const name = `Connector Operator ${crypto.randomUUID().slice(0, 8)}`;
		await signedInOperator(page, request, password, name);

		await openOwnPage(page, 'Claude connector');
		await fits('Claude connector');
		await expect(page.getByText('No key is on.')).toBeVisible();
		await page.getByRole('link', { name: 'Make a key' }).click();
		await fits('Check before you make a key for Claude');
		await page.getByLabel('Password').fill(password);
		await page.getByLabel('Authenticator app code').fill(STUB_TOTP_CODE);
		await page.getByRole('button', { name: 'Make the key' }).click();
		await fits(/^Key made, works until /);
		const token = await page.getByRole('group', { name: 'Key', exact: true }).locator('code').textContent();
		const address = await page.getByRole('group', { name: 'Server address' }).locator('code').textContent();

		const listTools = () =>
			// The preview server answers for ops here, on another port than the one ops names itself by.
			request.post(new URL(String(address)).pathname, {
				headers: { Authorization: `Bearer ${token}`, Accept: 'application/json, text/event-stream' },
				data: { jsonrpc: '2.0', id: 1, method: 'tools/list' }
			});
		const listed = await listTools();
		expect(listed.status()).toBe(200);
		expect(await listed.text()).toContain('set_flag_for_practice');

		await page.getByRole('link', { name: 'Back to Claude connector' }).click();
		await fits('Claude connector');
		await expect(page.getByText('Not used yet')).toHaveCount(0);
		await page.getByRole('link', { name: 'Turn off the key' }).click();
		await fits('Check before you turn off the key');
		await page.getByRole('button', { name: 'Turn off the key' }).click();
		await fits('Key turned off');
		const refused = await listTools();
		expect(refused.status()).toBe(401);

		await page.goto('/operator-log');
		const mine = page.getByRole('listitem').filter({ hasText: name });
		await expect(mine.getByRole('heading', { name: 'Made a Claude connector key' })).toBeVisible();
		await expect(mine.getByRole('heading', { name: 'Turned off a Claude connector key' })).toBeVisible();
	});
}
