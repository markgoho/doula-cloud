import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { bffPath } from './bffUrl';
import { staffLandingSettled } from './mountSettled';
import { seedFoundingOwner } from './staffSignup';
import { openUntoldTab } from './untoldTab';

test('a Staff member signs out and can no longer reach an authenticated screen', async ({
	page,
	request,
	context
}) => {
	const { email, password, idToken, practiceId } = await seedFoundingOwner(request, {
		practiceName: 'Lakeside Doulas',
		staffName: 'Robin Owner'
	});

	const staffHeaders = await signIn(request, API_URL, idToken);
	// #854: paired with the navigation, so the wait is in place before the
	// page can answer -- a tab still inside the landing screen's mount chain
	// when a session ends is taken to `?sessionEnded=true` by the refusal,
	// whichever tab ended it. See mountSettled.ts.
	await Promise.all([
		staffLandingSettled(page, practiceId),
		enterPractice(context, page, staffHeaders, practiceId)
	]);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

	// The control is in the Staff authenticated layout, so it is on this
	// screen and on every other one under practices/[practiceId].
	// Sign out moved behind the avatar menu when the shell landed (#452):
	// the menu is the person's, and Sign out is the one thing in it that
	// every screen under practices/[practiceId] still carries.
	await page.getByRole('button', { name: /Your account/ }).first().click();
	const askedWhoIsSignedIn = page.waitForResponse(
		(response) => new URL(response.url()).pathname === bffPath('GET /api/session', {}) && response.request().method() === 'GET'
	);
	await page.getByRole('button', { name: 'Sign out' }).first().click();

	// A deliberate sign-out lands on the plain login screen -- no
	// sessionEnded flag, which is api.ts's "your session expired under you"
	// path, not this one.
	await expect(page).toHaveURL(/\/login$/);
	const signedOut = page.getByRole('status').filter({ hasText: 'Signed out' });
	await expect(signedOut).toBeVisible();
	await expect(signedOut).toBeFocused();

	// The cookie was the browser's only credential, so it is gone with the
	// session.
	const cookies = await page.context().cookies();
	expect(
		cookies.find((c) => c.name === '__session'),
		'browser still holds a __session cookie after signing out'
	).toBeFalsy();

	// #4291: the login screen's own read answers 200 for nobody. Back, in
	// the same document, must not take that for a session that ended.
	await askedWhoIsSignedIn;
	const refused = page.waitForResponse((response) => response.status() === 401);
	await page.goBack();
	await refused;
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	await expect(page.getByText('For your security, we signed you out.')).toHaveCount(0);
	await expect(signedOut).toHaveCount(0);
	// #4315: the address follows the redirect, not only the screen.
	await expect(page).toHaveURL(new RegExp(String.raw`/login\?returnTo=%2Fpractices%2F${practiceId}$`));

	// Signing in from there lands on the page Back was going to.
	await page.getByLabel('Email address').fill(email);
	await page.getByLabel('Password').fill(password);
	await Promise.all([
		staffLandingSettled(page, practiceId),
		page.getByRole('button', { name: 'Sign in' }).click()
	]);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));
	await page.getByRole('button', { name: /Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();
	await expect(page).toHaveURL(/\/login$/);
	await expect(signedOut).toBeVisible();
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	await expect(signedOut).toHaveCount(0);

	// Going back to an authenticated screen bounces to login, carrying the
	// address to come back to. She signed out herself, so nothing says she
	// was signed out (#2259); return-after-sign-in.e2e.ts has the case that does.
	await page.goto(`/practices/${practiceId}`);
	await expect(page).toHaveURL(new RegExp(String.raw`/login\?returnTo=%2Fpractices%2F${practiceId}$`));
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	await expect(
		page.getByText('For your security, we signed you out. Sign in again to continue.')
	).toHaveCount(0);
});

// #3567: on a phone the account is rows inside More, not a popover that
// opened off the top of the screen. Reached by keyboard alone.
test('a Staff member signs out through More at 390px, by keyboard', async ({ page, request, context }) => {
	const { idToken, practiceId } = await seedFoundingOwner(request, {
		practiceName: 'Bayview Doulas',
		staffName: 'Jo Owner'
	});
	await page.setViewportSize({ width: 390, height: 844 });

	const staffHeaders = await signIn(request, API_URL, idToken);
	await Promise.all([
		staffLandingSettled(page, practiceId),
		enterPractice(context, page, staffHeaders, practiceId)
	]);

	const more = page.getByRole('button', { name: 'More', exact: true });
	await more.focus();
	await page.keyboard.press('Enter');
	const drawer = page.getByRole('dialog', { name: 'More' });
	await expect(drawer).toBeVisible();

	const signOut = drawer.getByRole('button', { name: 'Sign out' });
	await expect(signOut).toBeVisible();
	const box = await signOut.boundingBox();
	expect(box!.y).toBeGreaterThanOrEqual(0);
	expect(box!.y + box!.height).toBeLessThanOrEqual(844);
	await expect(drawer.getByRole('link', { name: 'Account' })).toBeVisible();
	await expect(drawer.getByRole('button', { name: 'Tell us what you think' })).toBeVisible();

	for (let presses = 0; presses < 30; presses += 1) {
		if (await signOut.evaluate((element) => element === document.activeElement)) break;
		await page.keyboard.press('Tab');
	}
	await expect(signOut).toBeFocused();
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(/\/login$/);
});

// The stale-tab case from #152: two tabs share one cookie, so the second
// tab signs out against a session the first already ended. It must land
// on the login screen like any other sign-out, not report an error --
// the end-session endpoint is idempotent.
test('a second tab signing out after the first shows no error', async ({ page, request, context }) => {
	const { idToken, practiceId } = await seedFoundingOwner(request, {
		practiceName: 'Hillcrest Doulas',
		staffName: 'Sam Owner'
	});

	const staffHeaders = await signIn(request, API_URL, idToken);
	// #854: the wait mountSettled.ts explains, paired with the navigation.
	await Promise.all([
		staffLandingSettled(page, practiceId),
		enterPractice(context, page, staffHeaders, practiceId)
	]);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

	// A second tab on the same browser context, so it carries the same
	// __session cookie -- and holds it after the first tab signs out.
	const staleTab = await openUntoldTab(context);
	// #854: the same wait the first tab gets above -- this is the tab whose
	// sign-out the test is about, so it is the one a late refusal would
	// steer off the plain /login it is heading for.
	await Promise.all([
		staffLandingSettled(staleTab, practiceId),
		staleTab.goto(`/practices/${practiceId}`)
	]);
	await staleTab.getByRole('button', { name: /Your account/ }).first().click();
	await expect(staleTab.getByRole('button', { name: 'Sign out' }).first()).toBeVisible();

	// Sign out moved behind the avatar menu when the shell landed (#452):
	// the menu is the person's, and Sign out is the one thing in it that
	// every screen under practices/[practiceId] still carries.
	await page.getByRole('button', { name: /Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();
	await expect(page).toHaveURL(/\/login$/);

	await staleTab.getByRole('button', { name: 'Sign out' }).first().click();

	await expect(staleTab).toHaveURL(/\/login$/);
	await expect(staleTab.getByRole('alert')).toHaveCount(0);
});

// #155: the other half of the two-tab guarantee -- a tab that never signs
// itself out still loses access once the *first* tab has ended the shared
// session, because both tabs carry the same __session cookie.
test('a second tab loses access once the first tab signs out, without itself signing out', async ({
	page,
	request,
	context
}) => {
	const { idToken, practiceId } = await seedFoundingOwner(request, {
		practiceName: 'Elm Street Doulas',
		staffName: 'Robin Owner'
	});

	const staffHeaders = await signIn(request, API_URL, idToken);
	// #854: the wait mountSettled.ts explains, paired with the navigation.
	await Promise.all([
		staffLandingSettled(page, practiceId),
		enterPractice(context, page, staffHeaders, practiceId)
	]);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

	const secondTab = await openUntoldTab(context);
	await secondTab.goto(`/practices/${practiceId}`);
	await expect(secondTab.locator('h1')).toHaveText('Overview');

	// Sign out moved behind the avatar menu when the shell landed (#452):
	// the menu is the person's, and Sign out is the one thing in it that
	// every screen under practices/[practiceId] still carries.
	await page.getByRole('button', { name: /Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();
	await expect(page).toHaveURL(/\/login$/);

	// No click, no reload of the tab's own doing -- a fresh navigation is
	// the case that matters: no tab is left holding live access once the
	// shared cookie is gone.
	await secondTab.goto(`/practices/${practiceId}`);
	await expect(secondTab).toHaveURL(new RegExp(String.raw`/login\?returnTo=%2Fpractices%2F${practiceId}$`));
	await expect(secondTab.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
