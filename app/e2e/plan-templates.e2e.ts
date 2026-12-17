import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { seedFoundingOwner } from './staffSignup';

// Exercises the Plan Templates list and its question drawers (#2193, #3617) end-to-end against the
// real API: signup's seeded defaults, adding a question in its drawer, moving it, and the
// plan-type switch. The pieces (planTemplate.ts, practiceQuestions.ts, PracticeQuestionList,
// PracticeQuestionForm) have their own Vitest coverage; this is the test that hits the real API.
test('Practice Owner adds a Plan Template question in its drawer and moves it to the top', async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);

	const staffHeaders = await signIn(request, API_URL, idToken);
	await enterPractice(context, page, staffHeaders, practiceId);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

	// Through Settings, which is where these screens live now that the
	// shell's six-item nav replaced the temporary header of links (#452).
	await page.getByRole('link', { name: 'Settings' }).first().click();
	// The list is rows of links beside a panel: the row is the way in.
	await page.getByRole('main').getByRole('link', { name: /^Care Plan/ }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/settings/plan-templates$`));

	// The seeded Care Plan questions, section headings among them, each a link to its own drawer.
	const changes = page.getByRole('main').getByRole('link').and(page.locator('[href*="/plan-templates/"]:not([href$="/new"])'));
	await expect(changes.first()).toBeVisible();
	const seededCount = await changes.count();
	expect(seededCount).toBeGreaterThan(0);

	// Add a question opens its drawer, which asks the kind of answer with the rest.
	await page.getByRole('link', { name: 'Add a question' }).click();
	await page.getByLabel('Kind of answer').selectOption({ label: 'Short answer' });
	await page.getByLabel('Question', { exact: true }).fill('Favorite music');
	await page.getByRole('button', { name: 'Save question' }).click();

	// Saved through the real API, and said on the list it lands on.
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/settings/plan-templates$`));
	await expect(page.getByRole('status').filter({ hasText: 'Care Plan questions saved' })).toBeVisible();
	await expect(changes).toHaveCount(seededCount + 1);
	await expect(changes.last()).toContainText('Favorite music');

	// Its own drawer moves it to the top of the list.
	await changes.last().click();
	await page.getByLabel('Place in the list').selectOption({ label: `1 of ${seededCount + 1}` });
	await page.getByRole('button', { name: 'Save question' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Care Plan questions saved' })).toBeVisible();
	await expect(changes.first()).toContainText('Favorite music');

	// The Birth Plan is a template of its own, read from the server.
	await page.getByRole('main').getByRole('link', { name: /^Birth Plan/ }).click();
	await expect(page).toHaveURL(/\?plan=birth_plan$/);
	await expect(changes.first()).not.toContainText('Favorite music');
	await expect(page.getByText('Favorite music')).toHaveCount(0);
});
