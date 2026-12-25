import { expect, test } from '@playwright/test';
import { signInThroughTheForm, typedCopies } from './device';
import { seedFoundingOwner } from './staffSignup';

// #1934, ADR-0059: a half-typed Client comes back after a reload of the tab, is
// not readable on the device, and is gone once the person has signed out.
test('A half-typed Client survives a reload and not a sign-out', async ({ page, request }) => {
	const owner = await seedFoundingOwner(request);
	const intake = `/practices/${owner.practiceId}/clients/new/name`;
	const givenName = page.getByLabel('Given name');
	await signInThroughTheForm(page, owner);
	await page.goto(intake);
	await givenName.fill('Quillfeather');
	await expect.poll(() => typedCopies(page)).toBe(1);

	expect(await page.evaluate(() => JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage)]))).not.toContain('Quillfeather');
	await page.reload();
	await expect(givenName).toHaveValue('Quillfeather');

	await page.getByRole('button', { name: /Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();
	await expect(page).toHaveURL(/\/login$/);
	expect(await typedCopies(page)).toBe(0);

	await signInThroughTheForm(page, owner);
	await page.goto(intake);
	await expect(givenName).toHaveValue('');
});
