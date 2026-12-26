import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { seedFoundingOwner } from './staffSignup';

// The Practice questions list and its question drawers (#2193, #3617) against the real API: a new
// Practice starts with none, a question is added in its drawer, archived from it, and collected
// again from the list.
test('Practice Owner adds, archives and collects again a Client field', async ({ page, request, context }) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);

	const staffHeaders = await signIn(request, API_URL, idToken);
	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(`/practices/${practiceId}/settings/client-fields`);

	await expect(page.getByText('No extra questions yet.')).toBeVisible();

	await page.getByRole('link', { name: 'Add a question' }).click();
	await page.getByRole('radio', { name: 'Choose one' }).click();
	await page.getByLabel('Question', { exact: true }).fill('How did you hear about us?');
	await page.getByLabel('Answers to choose from').fill('A friend\nA search');
	await page.getByRole('button', { name: 'Save question' }).click();

	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/settings/client-fields$`));
	await expect(page.getByRole('status').filter({ hasText: 'Practice questions saved' })).toBeVisible();
	await expect(page.getByRole('link', { name: /^How did you hear about us\?/ })).toBeVisible();

	// Saved, its kind of answer is kept; archiving it is confirmed first.
	await page.getByRole('link', { name: /^How did you hear about us\?/ }).click();
	await expect(page.getByText('Choose one', { exact: true })).toBeVisible();
	await expect(page.getByRole('radio')).toHaveCount(0);
	await page.getByRole('button', { name: 'Archive question' }).click();
	await page.getByRole('dialog', { name: /^Archive "/ }).getByRole('button', { name: 'Archive question' }).click();

	await expect(page.getByRole('heading', { name: 'Archived questions' })).toBeVisible();
	await expect(page.getByText('No extra questions yet.')).toBeVisible();

	await page.getByRole('button', { name: 'Collect again' }).click();
	await expect(page.getByRole('heading', { name: 'Archived questions' })).toHaveCount(0);
	await expect(page.getByRole('main').getByRole('link').and(page.locator('[href*="/client-fields/"]:not([href*="/new"])'))).toHaveCount(1);
});
