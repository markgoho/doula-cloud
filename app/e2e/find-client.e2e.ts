import { expect, test } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { seedFoundingOwner } from './staffSignup';

test('a Client is found from the menu of another screen, and the name is in no address', async ({ page, request, context }) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const staffHeaders = await signIn(request, API_URL, idToken);
	for (const givenName of ['Marisol', 'Tamsin']) {
		const created = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
			headers: staffHeaders,
			data: { givenName, familyName: 'Findtest' }
		});
		expect(created.ok(), await created.text()).toBe(true);
	}
	await enterPractice(context, page, staffHeaders, practiceId);
	const addresses: string[] = [];
	page.on('request', (sent) => {
		addresses.push(sent.url());
	});

	await page.goto(`/practices/${practiceId}/staff`);
	const search = page.getByRole('searchbox', { name: 'Find a Client', exact: true });
	await search.fill('findtest');
	await expect(page.getByRole('link', { name: /Tamsin Findtest/ })).toBeVisible();
	await search.fill('marisol');
	await expect(page.getByRole('link', { name: /Tamsin Findtest/ })).toHaveCount(0);
	await page.getByRole('link', { name: /Marisol Findtest/ }).first().click();

	await expect(page.getByRole('heading', { level: 1, name: 'Marisol Findtest' })).toBeVisible();
	expect(addresses.filter((address) => /marisol|findtest/i.test(address))).toEqual([]);
});
