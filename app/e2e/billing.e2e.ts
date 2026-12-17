import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { seedFoundingOwner } from './staffSignup';

// Exercises the Credits screen from app/src/routes/practices/[practiceId]/settings/credits end-to-end --
// billing.ts has its own Vitest coverage, but this is the only test that renders the actual route
// and hits the real API, proving the signup-bonus grant (#74) surfaces through GetBalanceHandler
// (#75) and the page.
test('Staff member can view the signup-bonus balance and ledger history', async ({ page, request, context }) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);

	const staffHeaders = await signIn(request, API_URL, idToken);
	await enterPractice(context, page, staffHeaders, practiceId);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

	await page.getByRole('navigation', { name: 'Practice' }).getByRole('link', { name: 'Settings' }).click();
	await page.getByRole('link', { name: /^Credits/ }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/settings/credits$`));

	// A brand-new Practice's balance is the +3 signup_bonus grant from
	// staffauth.signup, and nothing else. The cell reads "Welcome
	// credits", not the enum value -- #449 gave the ledger a second kind
	// of grant, and the screen names both in words.
	await expect(page.locator('dl', { has: page.getByText('Credit balance') })).toContainText('3');
	await expect(page.getByText('Welcome credits', { exact: true }).filter({ visible: true }).first()).toBeVisible();
	await expect(page.getByText('+3', { exact: true }).filter({ visible: true }).first()).toBeVisible();
});
