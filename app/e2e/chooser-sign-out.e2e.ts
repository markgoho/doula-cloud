import { expect, test } from '@playwright/test';
import { API_URL, PREVIEW_SERVER_ORIGIN } from './ports';
import { signIn } from './auth';
import { seedEngagement, seedSecondPractice } from './stack';
import { seedFoundingOwner } from './staffSignup';
import { seedPortalClient, signInPortalClient } from './portalClient';

// #3586: the two choosers on `/` name who is signed in and end the session,
// each to its own population's sign in, and Back does not bring the chooser
// back.
test('a Client signs out of the care chooser to Client sign in', async ({ page, request }) => {
	const { clientId, practiceId, clientEmail } = await seedPortalClient(request, 'Chooser Doulas');
	seedEngagement(clientId, practiceId);
	await signInPortalClient(page, request, clientEmail);

	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Your care' })).toBeVisible();
	await expect(page.getByText(clientEmail)).toBeVisible();

	await page.getByRole('button', { name: 'Sign out' }).click();

	await expect(page).toHaveURL(/\/portal\/login$/);
	await expect(page.getByRole('status').filter({ hasText: 'Signed out' })).toBeFocused();
	await page.goBack();
	await expect(page.getByRole('heading', { name: 'Your care' })).toHaveCount(0);
});

test('a Staff member signs out of the Practice chooser to Staff sign in', async ({ page, request, context }) => {
	const owner = await seedFoundingOwner(request, { practiceName: 'Chooser Collective', staffName: 'Sam Chooser' });
	seedSecondPractice(owner.staffId, 'Chooser Annex');
	const headers = await signIn(request, API_URL, owner.idToken);
	await context.addCookies([
		{
			name: '__session',
			value: headers.Cookie.replace('__session=', ''),
			url: PREVIEW_SERVER_ORIGIN,
			httpOnly: true,
			secure: false,
			sameSite: 'Lax'
		}
	]);

	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Choose a Practice' })).toBeVisible();
	await expect(page.getByText(owner.email)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Account' })).toBeVisible();

	await page.getByRole('button', { name: 'Sign out' }).click();

	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByRole('status').filter({ hasText: 'Signed out' })).toBeFocused();
	await page.goBack();
	await expect(page.getByRole('heading', { name: 'Choose a Practice' })).toHaveCount(0);
});
