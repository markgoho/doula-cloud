import { expect, test } from '@playwright/test';
import { seedFoundingOwner, uniqueEmail } from './staffSignup';

// #1650: the whole loop against the real BFF and the Auth emulator. The
// step-up, the move in Identity Platform and the move in Postgres are each
// covered elsewhere; that the new address then signs in is not.
test('An Owner changes the email address on /account and signs in with the new one', async ({ page, request }) => {
	const { email, password, practiceId } = await seedFoundingOwner(request, { practiceName: 'Riverside Doulas' });
	const newEmail = uniqueEmail('maya-moved');

	async function signInAs(address: string) {
		await page.getByLabel('Email address').fill(address);
		await page.getByLabel('Password').fill(password);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}`));
	}

	await page.goto('/login');
	await signInAs(email);

	await page.goto('/account');
	const row = page.locator('dl > div').filter({ hasText: 'Email address' });
	await row.getByRole('link', { name: 'Change' }).click();
	await page.getByLabel('What is your new email address?').fill(newEmail);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Confirm your password' })).toBeFocused();
	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page.getByRole('status').filter({ hasText: `Your email address is now ${newEmail}.` })).toBeFocused();
	await expect(row.getByText(newEmail)).toBeVisible();
	await expect(row.getByText(/^Changed /)).toBeVisible();

	await page.context().clearCookies();
	await page.goto('/login');
	await signInAs(newEmail);
});
