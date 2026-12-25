import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { seedClient } from './portalClient';
import { enterPractice, signIn } from './auth';
import { seedFoundingOwner } from './staffSignup';

test('Opening the details from the record header keeps the header on screen', async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const staffHeaders = await signIn(request, API_URL, idToken);
	const clientId = await seedClient(request, practiceId, staffHeaders, { givenName: 'Ada', familyName: 'Client' });
	await page.setViewportSize({ width: 1440, height: 600 });
	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(`/practices/${practiceId}/clients/${clientId}`);

	const name = page.getByRole('heading', { level: 1 });
	await expect(name).toBeInViewport();

	await page.getByRole('button', { name: /^Edit .*'s details$/ }).click();

	const details = page.getByRole('dialog', { name: 'Details' });
	await expect(details).toBeVisible();
	await expect(details.getByRole('link', { name: 'Change given name' })).toBeInViewport();
	await expect(name).toBeInViewport();
});
