import { expect, test } from '@playwright/test';
import { enterPractice, signIn } from './auth';
import { API_URL } from './ports';
import { seedClient } from './portalClient';
import { openSection } from './recordSection';
import { seedEngagement } from './stack';
import { seedFoundingOwner } from './staffSignup';

test('An Owner sets the missing rate from a Contract and goes back to it (#3768)', async ({ page, request, context }) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const headers = await signIn(request, API_URL, idToken);
	const clientId = await seedClient(request, practiceId, headers, { givenName: 'Tamara', familyName: 'Reyes' });
	const engagementId = seedEngagement(clientId, practiceId);

	await enterPractice(context, page, headers, practiceId);
	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);
	await openSection(page, 'Contract');
	await page.getByRole('link', { name: 'Set the birth rate' }).click();

	const wayBack = page.getByRole('link', { name: "Tamara's Contract" });
	await expect(wayBack).toBeVisible();
	await page.reload();
	await expect(wayBack).toBeVisible();

	await page.getByLabel('Birth rate').fill('1400');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Rates saved. Birth $1,400.00, postpartum none.' })).toBeVisible();
	await wayBack.click();

	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/engagements/${engagementId}#contract$`));
	await expect(page.getByRole('button', { name: 'Create a Draft Contract' })).toBeVisible();
	await expect(page.getByText(/no birth rate yet/)).toBeHidden();
});
