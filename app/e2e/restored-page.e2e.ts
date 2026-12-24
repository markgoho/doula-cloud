import { existsSync } from 'node:fs';
import { chromium, expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { enterPractice, signIn } from './auth';
import { bffUrl } from './bffUrl';
import { signInThroughTheForm } from './device';
import { portalEngagementSettled, staffLandingSettled } from './mountSettled';
import { API_URL } from './ports';
import { seedPortalClient, signInPortalClient } from './portalClient';
import { MAILBOX_URL } from './stack';
import { seedFoundingOwner } from './staffSignup';

const PRACTICE = 'Lantern Hill Doulas';

// Only full Chromium has a back/forward cache. CI installs it for this file; a machine without it
// has session-ended-back.e2e.ts, which sends the page the browser's event instead.
test.skip(!process.env.CI && !existsSync(chromium.executablePath()), 'full Chromium is not installed');
test.use({ channel: 'chromium', launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } });

/**
Leaves for another site, runs `end` there, and comes Back. Answers with how the page the browser
restored stood once it was shown, or nothing where the browser loaded it again instead.
*/
async function leaveAndComeBack(page: Page, end: () => Promise<unknown>): Promise<string | null> {
	await page.evaluate(() => {
		addEventListener('pageshow', (event) => {
			if (event instanceof PageTransitionEvent && event.persisted) sessionStorage.setItem('restored', getComputedStyle(document.body).visibility);
		});
	});
	await page.goto(MAILBOX_URL);
	await end();
	await page.goBack({ waitUntil: 'commit' });
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	return page.evaluate(() => sessionStorage.getItem('restored'));
}

for (const screen of ['/account', '/practices']) {
	test(`${screen} restored from the back/forward cache shows nothing once the session has ended`, async ({
		page,
		context,
		request
	}) => {
		const { idToken, practiceId } = await seedFoundingOwner(request, { practiceName: PRACTICE });
		const headers = await signIn(request, API_URL, idToken);
		await enterPractice(context, page, headers, practiceId);
		if (screen === '/account') await page.goto(screen);
		await expect(page.getByText(PRACTICE).filter({ visible: true }).first()).toBeVisible();

		const restored = await leaveAndComeBack(page, () => request.delete(bffUrl('DELETE /api/session', {}), { headers }));

		await expect(page).toHaveURL(/\/login\?/);
		await expect(page.getByText(PRACTICE)).toHaveCount(0);
		expect(restored).toBe('hidden');
	});
}

test("a Client's portal restored from the back/forward cache shows nothing once the session has ended", async ({
	page,
	context,
	request
}) => {
	const { clientEmail, engagementId } = await seedPortalClient(request, PRACTICE);
	await Promise.all([portalEngagementSettled(page, engagementId), signInPortalClient(page, request, clientEmail)]);
	const cookies = await context.cookies();
	const Cookie = `__session=${cookies.find(({ name }) => name === '__session')!.value}`;

	const restored = await leaveAndComeBack(page, () =>
		request.delete(bffUrl('DELETE /api/session', {}), { headers: { Cookie } })
	);

	await expect(page).toHaveURL(/\/portal\/login\?/);
	await expect(page.getByText(PRACTICE)).toHaveCount(0);
	expect(restored).toBe('hidden');
});

/**
Signs a Staff member in, leaves their Practice for another site, runs `meanwhile`, and comes Back with
no signal. Answers with whether the browser restored the page it had, rather than loading it.
*/
async function comeBackWithNoSignal(page: Page, request: APIRequestContext, meanwhile: () => Promise<unknown>) {
	const owner = await seedFoundingOwner(request, { practiceName: PRACTICE });
	await page.goto('/');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await Promise.all([staffLandingSettled(page, owner.practiceId), signInThroughTheForm(page, owner)]);
	await page.evaluate(() => Object.assign(globalThis, { isAsLeft: true }));
	await page.goto(MAILBOX_URL);
	await meanwhile();
	await page.context().setOffline(true);
	await page.goBack({ waitUntil: 'commit' });
	return () => page.evaluate(() => 'isAsLeft' in globalThis);
}

test('with no signal, a Practice restored after a sign-out in another tab draws nothing of it', async ({ page, request }) => {
	await comeBackWithNoSignal(page, request, async () => {
		const other = await page.context().newPage();
		await other.goto('/account');
		await other.getByRole('button', { name: /Your account/ }).first().click();
		await other.getByRole('button', { name: 'Sign out' }).first().click();
		await expect(other).toHaveURL(/\/login$/);
	});

	await expect(page.getByText('Check your connection and try again.').first()).toBeVisible();
	await expect(page.getByText(PRACTICE)).toHaveCount(0);
});

test('with no signal, a Practice restored while its session is live stays as it was left', async ({ page, request }) => {
	const isAsLeft = await comeBackWithNoSignal(page, request, () => Promise.resolve());

	await expect(page.getByText(PRACTICE).filter({ visible: true }).first()).toBeVisible();
	expect(await isAsLeft()).toBe(true);
});
