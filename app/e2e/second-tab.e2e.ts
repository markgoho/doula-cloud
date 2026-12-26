import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { enterPractice, signIn } from './auth';
import { bffPath, bffUrl } from './bffUrl';
import { signInThroughTheForm } from './device';
import { deviceCopySettled, portalEngagementSettled, staffLandingSettled } from './mountSettled';
import { API_URL } from './ports';
import { seedClient, seedPortalClient, signInPortalClient } from './portalClient';
import { seedFoundingOwner } from './staffSignup';

const PRACTICE = 'Lantern Hill Doulas';
const CLIENT = 'Millie Thornbury';
const ENDED = 'For your security, we signed you out. Sign in again to continue.';

/**
An Owner signed in through the form in `page`, and a second tab on their Client's record.
*/
async function setupStaff(page: Page, request: APIRequestContext) {
	const owner = await seedFoundingOwner(request, { practiceName: PRACTICE });
	const headers = await signIn(request, API_URL, owner.idToken);
	const clientId = await seedClient(request, owner.practiceId, headers, { givenName: 'Millie', familyName: 'Thornbury' });
	await Promise.all([staffLandingSettled(page, owner.practiceId), deviceCopySettled(page, owner.practiceId), signInThroughTheForm(page, owner)]);
	const second = await page.context().newPage();
	await Promise.all([deviceCopySettled(second, owner.practiceId), second.goto(`/practices/${owner.practiceId}/clients/${clientId}`)]);
	await expect(second.getByRole('heading', { level: 1, name: CLIENT })).toBeVisible();
	return { owner, second };
}

async function setupPortal(page: Page, request: APIRequestContext) {
	const seeded = await seedPortalClient(request, PRACTICE);
	await Promise.all([portalEngagementSettled(page, seeded.engagementId), signInPortalClient(page, request, seeded.clientEmail)]);
	const second = await page.context().newPage();
	await second.goto(`/portal/engagements/${seeded.engagementId}/messages`);
	await expect(second.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
	return { ...seeded, second };
}

async function signOut(page: Page) {
	await page.getByRole('button', { name: /Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();
}

async function endSessionOf(page: Page, request: APIRequestContext) {
	const cookies = await page.context().cookies();
	const Cookie = `__session=${cookies.find(({ name }) => name === '__session')!.value}`;
	const ended = await request.delete(bffUrl('DELETE /api/session', {}), { headers: { Cookie } });
	expect(ended.ok(), `end session: ${ended.status()}`).toBe(true);
}

/**
Notes whether any of `texts` is drawn, for however short a time, in any page `tab` loads from now on.
*/
async function watchEveryLoad(tab: Page, texts: string[]): Promise<() => Promise<string | null>> {
	await tab.addInitScript((wanted) => {
		new MutationObserver(() => {
			const drawn = document.querySelector('body')?.textContent ?? '';
			for (const text of wanted) if (drawn.includes(text)) sessionStorage.setItem('drawn', text);
		}).observe(document, { childList: true, subtree: true, characterData: true });
	}, texts);
	return () => tab.evaluate(() => sessionStorage.getItem('drawn'));
}

async function signInHere(tab: Page, { email, password }: { email: string; password: string }) {
	await tab.getByLabel('Email address').fill(email);
	await tab.getByLabel('Password').fill(password);
	await tab.getByRole('button', { name: 'Sign in' }).click();
}

const signInHeading =(tab: Page) => tab.getByRole('heading', { name: 'Sign in' });

test('Sign out in one Staff tab takes the other to sign-in, and Back there draws nobody', async ({ page, request }) => {
	const { second } = await setupStaff(page, request);
	const seen = await watchEveryLoad(second, [PRACTICE, CLIENT, 'Millie']);

	await signOut(page);

	await expect(second).toHaveURL(/\/login$/);
	await expect(signInHeading(second)).toBeVisible();
	await expect(second.getByText(ENDED)).toHaveCount(0);
	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByRole('status').filter({ hasText: 'Signed out' })).toBeVisible();

	await second.goBack();
	await second.goForward();
	await expect(signInHeading(second)).toBeVisible();
	expect(await seen()).toBeNull();
});

test('Sign out in one portal tab takes the other to the portal sign-in, and Back there draws nobody', async ({
	page,
	request
}) => {
	const { second, engagementId } = await setupPortal(page, request);
	await second.getByRole('navigation').getByRole('link', { name: 'Invoices', exact: true }).first().click();
	await expect(second).toHaveURL(new RegExp(`/portal/engagements/${engagementId}/invoices$`));
	const seen = await watchEveryLoad(second, [PRACTICE]);

	await signOut(page);

	await expect(second).toHaveURL(/\/portal\/login$/);
	await expect(signInHeading(second)).toBeVisible();
	await second.goBack();
	await expect(second).toHaveURL(/\/portal\/login\?/);
	await expect(signInHeading(second)).toBeVisible();
	expect(await seen()).toBeNull();
});

test('Sign out of a Practice takes a portal tab to the portal sign-in: the browser holds one session', async ({
	page,
	request
}) => {
	const { second, practiceId, staffHeaders } = await setupPortal(page, request);
	await Promise.all([staffLandingSettled(page, practiceId), enterPractice(page.context(), page, staffHeaders, practiceId)]);

	await signOut(page);

	await expect(second).toHaveURL(/\/portal\/login$/);
	await expect(second.getByText(PRACTICE)).toHaveCount(0);
	await expect(page).toHaveURL(/\/login$/);
});

test('A session one tab finds ended takes the other to sign-in, which says so', async ({ page, request }) => {
	const { second, owner } = await setupStaff(page, request);
	await endSessionOf(page, request);

	await page.getByRole('navigation', { name: 'Practice' }).getByRole('link', { name: 'Staff', exact: true }).first().click();

	await expect(second).toHaveURL(
		new RegExp(String.raw`/login\?sessionEnded=true&returnTo=%2Fpractices%2F${owner.practiceId}%2Fclients%2F`)
	);
	await expect(second.getByText(ENDED)).toBeVisible();
	await expect(second.getByText(CLIENT)).toHaveCount(0);
	await expect(page).toHaveURL(/\/login\?sessionEnded=true/);
});

test('A tab whose own background sync finds the session ended goes to sign-in, and so does the other (#4520)', async ({
	page,
	request
}) => {
	const { second, owner } = await setupStaff(page, request);
	const { practiceId } = owner;
	const record = second.url();
	await second.route(bffPath('GET /api/practices/{practiceId}/device-copy', { practiceId }), (route) => route.fulfill({ status: 503 }));
	const sync = async (status: number) => {
		const answered = second.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === bffPath('GET /api/practices/{practiceId}/device-copy', { practiceId }) &&
				response.status() === status
		);
		await second.evaluate(() => dispatchEvent(new Event('online')));
		await answered;
	};
	await endSessionOf(page, request);

	await sync(503);
	await expect(second.getByRole('heading', { level: 1, name: CLIENT })).toBeVisible();
	expect(second.url()).toBe(record);

	await second.unrouteAll();
	await sync(401);
	await expect(second).toHaveURL(
		new RegExp(String.raw`/login\?sessionEnded=true&returnTo=%2Fpractices%2F${practiceId}%2Fclients%2F`)
	);
	await expect(second.getByText(ENDED)).toBeVisible();
	await expect(second.getByText(CLIENT)).toHaveCount(0);
	await expect(page).toHaveURL(/\/login\?sessionEnded=true/);

	await signInHere(second, owner);
	await expect(second).toHaveURL(record);
	await expect(second.getByRole('heading', { level: 1, name: CLIENT })).toBeVisible();
});

test('Signing in to a Practice in one tab leaves nothing of the Client in a portal tab', async ({ page, request }) => {
	const { second, staffEmail, practiceId } = await setupPortal(page, request);
	const seen = await watchEveryLoad(second, [PRACTICE]);

	await page.goto('/login');
	await signInHere(page, { email: staffEmail, password: 'staff-password-123' });
	await page.getByRole('button', { name: 'Continue and sign out' }).click();

	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));
	await expect(second).toHaveURL(/\/portal\/login\?/);
	expect(await seen()).toBeNull();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));
});

test('A sign-in as another Staff member leaves nothing of the first in the second tab', async ({ page, request }) => {
	const next = await seedFoundingOwner(request, { practiceName: 'Cobble Lane Doulas', staffName: 'Imogen Farrow' });
	const waiting = await page.context().newPage();
	await waiting.goto('/login');
	await expect(signInHeading(waiting)).toBeVisible();
	const { second } = await setupStaff(page, request);
	const seen = await watchEveryLoad(second, [PRACTICE, CLIENT, 'Millie']);

	await signInHere(waiting, next);

	await expect(waiting).toHaveURL(new RegExp(`/practices/${next.practiceId}$`));
	await expect(second.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(second.getByText(CLIENT)).toHaveCount(0);
	await expect(page.getByText(PRACTICE)).toHaveCount(0);
	expect(await seen()).toBeNull();
});
