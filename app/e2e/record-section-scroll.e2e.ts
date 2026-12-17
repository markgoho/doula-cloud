import { expect, test } from '@playwright/test';
import { seedPortalClient } from './portalClient';
import { enterPractice } from './auth';

test('Opening the details from the record header keeps the header on screen', async ({
	page,
	request,
	context
}) => {
	const { practiceId, clientId, staffHeaders } = await seedPortalClient(request, 'Riverside Doulas');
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
