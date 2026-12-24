import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { enterPractice, signIn } from './auth';
import { bffPath, bffUrl } from './bffUrl';
import { portalEngagementSettled, staffLandingSettled } from './mountSettled';
import { API_URL } from './ports';
import { seedClient, seedPortalClient, signInPortalClient } from './portalClient';
import { seedFoundingOwner } from './staffSignup';
import { leaveUntold } from './untoldTab';

const NAME = 'Rowan Ashdown';
const PRACTICE = 'Lantern Hill Doulas';
const SESSION_ENDED = /\/login\?sessionEnded=true/;
const SIGN_IN_AGAIN = /\/login\?/;

/**
Ends the session at the service and leaves this browser its cookie, as an expiry or a sign-out elsewhere does.
*/
async function endSession(request: APIRequestContext, headers: { Cookie: string }) {
	const ended = await request.delete(bffUrl('DELETE /api/session', {}), { headers });
	expect(ended.ok(), `end session: ${ended.status()}`).toBe(true);
}

async function cookieOf(page: Page): Promise<{ Cookie: string }> {
	const cookies = await page.context().cookies();
	return { Cookie: `__session=${cookies.find(({ name }) => name === '__session')!.value}` };
}

/**
Notes which of `texts` is in the document at any time from now on, for however short a time.
*/
async function watchFor(page: Page, texts: string[]): Promise<() => Promise<string[]>> {
	const watching = await page.evaluateHandle((wanted) => {
		const seen = new Set<string>();
		new MutationObserver(() => {
			for (const text of wanted) if (document.body.textContent.includes(text)) seen.add(text);
		}).observe(document, { childList: true, subtree: true, characterData: true });
		return { seen: () => [...seen] };
	}, texts);
	return () => watching.evaluate((each) => each.seen());
}

function countAccountReads(page: Page): { made: number } {
	const reads = { made: 0 };
	page.on('request', (sent) => {
		if (new URL(sent.url()).pathname === bffPath('GET /api/staff/session', {})) reads.made += 1;
	});
	return reads;
}

async function openAccount(page: Page, email: string) {
	await page.getByRole('button', { name: /Your account/ }).first().click();
	await page.getByRole('link', { name: 'Account', exact: true }).first().click();
	await expect(page).toHaveURL(/\/account$/);
	await expect(page.getByText(email).filter({ visible: true }).first()).toBeVisible();
}

async function setupStaff(page: Page, request: APIRequestContext) {
	const owner = await seedFoundingOwner(request, { practiceName: PRACTICE, staffName: NAME });
	const headers = await signIn(request, API_URL, owner.idToken);
	await seedClient(request, owner.practiceId, headers, { givenName: 'Millie', familyName: 'Thornbury' });
	await Promise.all([
		staffLandingSettled(page, owner.practiceId),
		enterPractice(page.context(), page, headers, owner.practiceId)
	]);
	const goTo = (name: string) =>
		page.getByRole('navigation', { name: 'Practice' }).getByRole('link', { name, exact: true }).first().click();
	return { ...owner, headers, goTo };
}

test('Back to the account screen names nobody once a session ended by itself, and the next person sees their own', async ({
	page,
	request
}) => {
	const { email, headers } = await setupStaff(page, request);
	await openAccount(page, email);
	await endSession(request, headers);
	await page.getByRole('link', { name: `Back to ${PRACTICE}` }).click();
	await expect(page).toHaveURL(SESSION_ENDED);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

	const seen = await watchFor(page, [email, NAME]);
	const reads = countAccountReads(page);
	await page.goBack();
	await expect.poll(() => reads.made).toBe(1);
	await expect(page).toHaveURL(SIGN_IN_AGAIN);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	expect(await seen()).toEqual([]);

	const next = await seedFoundingOwner(request, { practiceName: 'Cobble Lane Doulas', staffName: 'Imogen Farrow' });
	await page.getByLabel('Email address').fill(next.email);
	await page.getByLabel('Password').fill(next.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/account$/);
	await expect(page.getByText(next.email).filter({ visible: true }).first()).toBeVisible();
	expect(await seen()).toEqual([]);
});

test('Forward to the account screen asks the service first when another tab has signed out', async ({ page, request }) => {
	await leaveUntold(page);
	const { email, practiceId } = await setupStaff(page, request);
	await openAccount(page, email);
	await page.goBack();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));
	await expect(page.getByText(email)).toHaveCount(0);

	const otherTab = await page.context().newPage();
	await otherTab.goto('/account');
	await otherTab.getByRole('button', { name: /Your account/ }).first().click();
	await otherTab.getByRole('button', { name: 'Sign out' }).first().click();
	await expect(otherTab).toHaveURL(/\/login$/);

	const seen = await watchFor(page, [email]);
	await page.goForward();
	await expect(page).toHaveURL(SIGN_IN_AGAIN);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	expect(await seen()).toEqual([]);
});

test('Back and Forward to a Practice draw nothing of it once the session has ended', async ({ page, request }) => {
	const { email, practiceId, headers, goTo } = await setupStaff(page, request);
	await goTo('Clients');
	await page.getByRole('link', { name: 'No work yet', exact: true }).click();
	await expect(page.getByRole('link', { name: 'Millie Thornbury' })).toBeVisible();
	await endSession(request, headers);
	await goTo('Staff');
	await expect(page).toHaveURL(SESSION_ENDED);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

	const seen = await watchFor(page, [email, NAME, PRACTICE, 'Millie', 'Overview']);
	const refusedAt = (screen: string) =>
		expect(page).toHaveURL(new RegExp(String.raw`/login\?.*returnTo=%2Fpractices%2F${practiceId}%2F${screen}`));
	await page.goBack();
	await refusedAt('staff');
	await page.goBack();
	await refusedAt('clients');
	await page.goForward();
	await refusedAt('staff');
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	expect(await seen()).toEqual([]);
});

test('Back to a Practice with no signal does not bring back a session that ended', async ({ page, request }) => {
	const { headers, goTo } = await setupStaff(page, request);
	await endSession(request, headers);
	await goTo('Staff');
	await expect(page).toHaveURL(SESSION_ENDED);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

	const seen = await watchFor(page, [NAME, PRACTICE]);
	await page.route((url) => url.pathname.startsWith('/api/'), (route) => route.abort('internetdisconnected'));
	await page.goBack();
	await expect(page.getByRole('heading', { name: 'Sign in' })).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	expect(await seen()).toEqual([]);
});

test("Back and Forward to a Client's portal draw nothing of it once the session has ended", async ({ page, request }) => {
	const { clientEmail, engagementId } = await seedPortalClient(request, PRACTICE);
	await Promise.all([portalEngagementSettled(page, engagementId), signInPortalClient(page, request, clientEmail)]);
	const goTo = (name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true }).first().click();
	await goTo('Messages');
	await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
	await endSession(request, await cookieOf(page));
	await goTo('Invoices');
	await expect(page).toHaveURL(SESSION_ENDED);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

	const seen = await watchFor(page, [clientEmail, PRACTICE, 'Your care', 'Pat']);
	await page.goBack();
	await expect(page).toHaveURL(SIGN_IN_AGAIN);
	await page.goBack();
	await expect(page).toHaveURL(SIGN_IN_AGAIN);
	await page.goForward();
	await expect(page).toHaveURL(SIGN_IN_AGAIN);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	expect(await seen()).toEqual([]);
});

/**
Holds whatever the sign-in page has still to load, so a redirect to it stays under way until `release`.
*/
async function holdSignIn(page: Page) {
	const asked = Promise.withResolvers<void>();
	const released = Promise.withResolvers<void>();
	await page.route('**/_app/immutable/**', async (route) => {
		asked.resolve();
		await released.promise;
		await route.continue();
	});
	return { isUnderWay: asked.promise, release: () => released.resolve() };
}

test.describe('while the way to the sign-in page is still loading (#4520)', () => {
	test.use({ serviceWorkers: 'block' });

	for (const presses of [['Back'], ['Back', 'Forward']]) {
		test(`${presses.join(' then ')} still ends at the sign-in page, on no error`, async ({ page, request }) => {
			const { headers, goTo } = await setupStaff(page, request);
			await goTo('Staff');
			await expect(page.getByRole('heading', { level: 1, name: 'Staff' })).toBeVisible();
			const answered = (route: string, status: number) =>
				page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(route) && response.status() === status);
			await goTo('Settings');
			await page.getByRole('main').getByRole('link', { name: /^Request link/ }).first().click();
			await expect(page).toHaveURL(/\/settings\/request-link$/);
			await page.waitForLoadState('networkidle');
			await endSession(request, headers);
			const seen = await watchFor(page, ['invalid session', 'Failed to load']);
			const wayToSignIn = await holdSignIn(page);

			await goTo('Staff');
			await wayToSignIn.isUnderWay;
			for (const press of presses) {
				const read = answered(press === 'Back' ? '/request-link' : '/staff', 401);
				await (press === 'Back' ? page.goBack() : page.goForward());
				await read;
			}
			wayToSignIn.release();

			await expect(page).toHaveURL(SESSION_ENDED);
			await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
			await expect(page.getByText('For your security, we signed you out.')).toBeVisible();
			expect(await seen()).toEqual([]);
		});
	}
});

// The headless shell has no back/forward cache, so the browser's own event is sent instead.
for (const screen of ['/account', '/practices', '/portal']) {
	test(`${screen} restored from the back/forward cache is hidden and asks the service again`, async ({ page, request }) => {
		if (screen === '/portal') {
			const { clientEmail, engagementId } = await seedPortalClient(request, PRACTICE);
			await Promise.all([portalEngagementSettled(page, engagementId), signInPortalClient(page, request, clientEmail)]);
		} else {
			const { email } = await setupStaff(page, request);
			if (screen === '/account') await openAccount(page, email);
		}
		await endSession(request, await cookieOf(page));

		const visibility = await page.evaluate(() => {
			dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
			return getComputedStyle(document.body).visibility;
		});

		expect(visibility).toBe('hidden');
		await expect(page).toHaveURL(SIGN_IN_AGAIN);
		await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
		await expect(page.getByText(PRACTICE)).toHaveCount(0);
	});
}
