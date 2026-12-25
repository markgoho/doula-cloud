import { expect, test, type Page } from '@playwright/test';
import { parseJson } from '#lib/readJson.js';
import { signIn } from './auth';
import { bffUrl } from './bffUrl';
import { API_URL } from './ports';
import { signInPortalClient } from './portalClient';
import { seedClientPortalUser, seedEngagement } from './stack';
import { seedFoundingOwner, uniqueEmail } from './staffSignup';

/**
Every path the worker holds, once it controls the page.
*/
async function pathsOnDevice(page: Page): Promise<string[]> {
	return page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		const names = await caches.keys();
		const shells = await Promise.all(names.map((name) => caches.open(name)));
		const requests = await Promise.all(shells.map((shell) => shell.keys()));
		return requests.flat().map(({ url }) => new URL(url).pathname);
	});
}

async function expectUnreachable(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await expect(page.getByRole('heading', { name: 'We could not reach the service' })).toBeVisible();
	await expect(page.getByText('Check your connection and try again.')).toBeVisible();
}

test('with no signal, the Staff side and the portal open on the app, which says so (#1929)', async ({
	page,
	context
}) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	const paths = await pathsOnDevice(page);
	expect(paths).toContain('/');
	expect(paths.some((path) => path.startsWith('/_app/immutable/'))).toBe(true);

	await context.setOffline(true);

	await expectUnreachable(page, '/');
	await expectUnreachable(page, '/practices/practice-1/clients');
	await expectUnreachable(page, '/practices/practice-1/on-call');
	await expectUnreachable(page, '/portal/engagements/engagement-1');
});

test('a Client using the portal leaves nothing of the portal in the worker’s caches (#1929)', async ({
	page,
	request,
	context
}) => {
	const email = uniqueEmail('client');
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const headers = await signIn(request, API_URL, idToken);
	const created = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers,
		data: { givenName: 'Pat', familyName: 'Client', email }
	});
	const { id: clientId } = parseJson<{ id: string }>(await created.text());
	const engagementId = seedEngagement(clientId, practiceId);
	seedClientPortalUser(email, clientId);
	await signInPortalClient(page, request, email);
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));
	await pathsOnDevice(page);

	await page.reload();
	await page.getByRole('link', { name: 'Messages' }).first().click();
	await expect(page.getByText('No messages yet.')).toBeVisible();

	const paths = await pathsOnDevice(page);
	expect(paths.length).toBeGreaterThan(0);
	expect(paths.filter((path) => path.startsWith('/api') || path.startsWith('/portal'))).toEqual([]);

	await context.setOffline(true);
	await expectUnreachable(page, `/portal/engagements/${engagementId}`);
});
