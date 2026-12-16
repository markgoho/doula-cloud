import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { seedFoundingOwner } from './staffSignup';

// #3226: a refused Practice session read leaves each page drawing what its
// own reads gave it, with a way to read the session again.
test('A refused Practice session read leaves the Clients list and a Client record drawn', async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const staffHeaders = await signIn(request, API_URL, idToken);
	const created = await request.post(`${API_URL}/api/practices/${practiceId}/clients`, {
		headers: staffHeaders,
		data: { givenName: 'Millie', familyName: 'Refused', email: `millie-${Date.now()}@example.test`, phone: '585-555-0142' }
	});
	expect(created.ok(), `create client: ${created.status()} ${await created.text()}`).toBe(true);
	await page.setViewportSize({ width: 1440, height: 900 });
	await enterPractice(context, page, staffHeaders, practiceId);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

	const sessionPath = `**/api/practices/${practiceId}/session`;
	await page.route(sessionPath, (route) =>
		route.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"INTERNAL","message":"boom"}' })
	);
	const refused = page.getByRole('alert').filter({ hasText: "We could not load this Practice's details." });
	// The session is read once per Practice (#3603, ADR-0078), so the refusal is met where the Practice is opened.
	await page.reload();
	await expect(refused).toBeVisible();

	await test.step('the Clients list', async () => {
		await page.getByRole('navigation').getByRole('link', { name: 'Clients' }).first().click();
		await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/clients`));
		await expect(refused).toBeVisible();
		await page.getByText('More filters').click();
		await page.getByRole('checkbox', { name: 'Also show anyone not yet in care' }).check();
		await page.getByRole('button', { name: 'Apply' }).click();
		await expect(page.getByRole('link', { name: 'Millie Refused' })).toBeVisible();
		await expect(refused).toBeVisible();
	});

	await test.step("the Client's record", async () => {
		await page.getByRole('link', { name: 'Millie Refused' }).click();
		await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/clients/[^/?]+$`));
		await expect(page.getByRole('heading', { level: 1, name: 'Millie Refused' })).toBeVisible();
		await expect(page.locator('a[href="tel:+15855550142"]').first()).toBeVisible();
		await expect(refused).toBeVisible();
	});

	await test.step("the Client's record, opened fresh", async () => {
		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Millie Refused' })).toBeVisible();
		await expect(page.locator('a[href="tel:+15855550142"]').first()).toBeVisible();
		await expect(refused).toBeVisible();
	});

	await test.step('Try again, once the read is answered', async () => {
		await page.unroute(sessionPath);
		await page.getByRole('button', { name: 'Try again' }).click();
		await expect(refused).toBeHidden();
		await expect(page.getByRole('heading', { level: 1, name: 'Millie Refused' })).toBeVisible();
	});
});
