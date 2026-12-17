import { expect, test } from '@playwright/test';
import { seedPortalClient, signInPortalClient } from './portalClient';

// #3686: a Client asks for a visit from "Your care", changes the request and
// cancels it, on the real stack. Asking needs a signal, so with none the form
// says so and keeps what was typed.
const UNREACHABLE = 'We could not reach the service. Check your connection and try again.';

test('A Client asks for a visit, changes the request and cancels it', async ({ page, request, context }) => {
	const { engagementId, clientEmail } = await seedPortalClient(request, 'Riverside Doulas');
	await signInPortalClient(page, request, clientEmail);
	await page.goto(`/portal/engagements/${engagementId}`);

	await page.getByRole('button', { name: 'Ask for a visit' }).click();
	const drawer = page.getByRole('dialog', { name: 'Ask for a visit' });
	await drawer.getByRole('button', { name: 'Ask for a visit' }).click();
	await expect(drawer.getByText('Pick at least one day')).toBeVisible();

	const days = drawer.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox');
	await expect(days).toHaveCount(14);
	await days.nth(2).click();
	await days.nth(3).click();
	await drawer.getByRole('checkbox', { name: 'Morning' }).click();
	await drawer.getByLabel('Note (optional)').fill('Could we go over the birth plan again?');

	await context.setOffline(true);
	try {
		await drawer.getByRole('button', { name: 'Ask for a visit' }).click();
		await expect(drawer.getByRole('alert').getByText(UNREACHABLE)).toBeVisible();
		await expect(drawer.getByLabel('Note (optional)')).toHaveValue('Could we go over the birth plan again?');
	} finally {
		await context.setOffline(false);
	}

	await drawer.getByRole('button', { name: 'Ask for a visit' }).click();
	await expect(page.getByText('You asked for a visit', { exact: true })).toBeVisible();
	await expect(page.getByText('Could we go over the birth plan again?')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Ask for a visit' })).toHaveCount(0);

	await page.reload();
	await expect(page.getByText('You asked for a visit', { exact: true })).toBeVisible();

	await page.getByRole('button', { name: 'Change' }).click();
	const change = page.getByRole('dialog', { name: 'Change the request' });
	await expect(change.getByRole('group', { name: 'Which days work?' }).getByRole('checkbox').nth(2)).toBeChecked();
	await change.getByLabel('Note (optional)').fill('Mornings only, please.');
	await change.getByRole('button', { name: 'Save the request' }).click();
	await expect(page.getByRole('status').getByText('Request saved')).toBeVisible();
	await expect(page.getByText('Mornings only, please.')).toBeVisible();

	await page.getByRole('button', { name: 'Cancel the request' }).click();
	await expect(page.getByRole('status').getByText('Request canceled')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Ask for a visit' })).toBeFocused();
	await expect(page.getByText('You asked for a visit', { exact: true })).toHaveCount(0);
});
