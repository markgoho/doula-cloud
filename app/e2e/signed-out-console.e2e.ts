import { expect, test } from '@playwright/test';
import { bffPath } from './bffUrl';

for (const path of ['/', '/login', '/portal/login', '/signup']) {
	test(`a signed-out visit to ${path} logs no error in the console (#4291)`, async ({ page }) => {
		const errors: string[] = [];
		page.on('console', (message) => {
			if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`);
		});

		const answered = page.waitForResponse((response) => new URL(response.url()).pathname === bffPath('GET /api/session', {}));
		await page.goto(path);
		const response = await answered;

		expect(await response.json()).toEqual({ signedInAs: 'nobody' });
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		expect(errors).toEqual([]);
	});
}
