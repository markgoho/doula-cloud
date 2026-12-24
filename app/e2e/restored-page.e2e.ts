import { existsSync } from 'node:fs';
import { chromium, expect, test, type Page } from '@playwright/test';
import { enterPractice, signIn } from './auth';
import { bffUrl } from './bffUrl';
import { portalEngagementSettled } from './mountSettled';
import { API_URL } from './ports';
import { seedPortalClient, signInPortalClient } from './portalClient';
import { MAILBOX_URL } from './stack';
import { seedFoundingOwner } from './staffSignup';

const PRACTICE = 'Lantern Hill Doulas';

// Only full Chromium has a back/forward cache, and CI installs the headless shell alone:
// there, session-ended-back.e2e.ts sends the page the browser's event instead.
test.skip(!existsSync(chromium.executablePath()), 'full Chromium is not installed');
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
