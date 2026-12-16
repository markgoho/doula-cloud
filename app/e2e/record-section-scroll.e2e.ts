import { expect, test } from '@playwright/test';
import { seedPortalClient } from './portalClient';
import { enterPractice } from './auth';

test('Picking a section beside the list keeps the record header on screen', async ({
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

	await page.getByRole('complementary', { name: 'Facts' }).locator('a[href="#details"]').click();

	const details = page.getByRole('heading', { level: 2, name: 'Details', exact: true });
	await expect(details).toBeFocused();
	await expect(details).toBeInViewport();
	await expect(name).toBeInViewport();
});
