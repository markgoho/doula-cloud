import { expect, test } from '@playwright/test';
import { portalEngagementSettled } from './mountSettled';
import { seedPortalClient, signInPortalClient } from './portalClient';
import { openUntoldTab } from './untoldTab';

test('a Client signs out and can no longer reach their Engagement', async ({ page, request }) => {
	const practiceName = 'Meadowbrook Doulas';
	const { clientEmail, engagementId } = await seedPortalClient(request, practiceName);

	// #854: paired with the sign-in walk, so the wait is in place before the
	// hub can answer -- a tab still inside the Engagement hub's mount chain
	// when a session ends is taken to `?sessionEnded=true` by the refusal,
	// which would overwrite the plain login screen this sign-out is heading
	// for. See mountSettled.ts.
	await Promise.all([
		portalEngagementSettled(page, engagementId),
		signInPortalClient(page, request, clientEmail)
	]);
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));
	await expect(page.getByRole('heading', { name: 'Your care' })).toBeVisible();

	// The control is in the portal authenticated layout, so it is on this
	// screen and on every other one under portal/engagements/[engagementId].
	await page.getByRole('button', { name: /^Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();

	// The *portal* login screen, not the Staff one at /login -- and the
	// plain one, with no sessionEnded flag: that is api.ts's "your session
	// expired under you" path, not a deliberate sign-out.
	await expect(page).toHaveURL(/\/portal\/login$/);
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

	// Pressing Back is the case that matters for a borrowed phone: a
	// history pop, not a fresh navigation. Nothing on the Engagement screen
	// renders before its own authenticated fetch answers (the page has no
	// SSR'd copy to fall back on), so the 401 bounces the pop to the portal
	// login screen with no pregnancy or birth information ever painted.
	// #2496: the refused page rides along as returnTo, with no
	// sessionEnded flag, since she signed out herself.
	const backToEngagement = new RegExp(String.raw`/portal/login\?returnTo=%2Fportal%2Fengagements%2F${engagementId}$`);
	await page.goBack();
	await expect(page).toHaveURL(backToEngagement);
	await expect(signedOut).toHaveCount(0);
	// #296: the hub's own `<h1>`. It has to be the heading the hub renders
	// today, not the one it used to: a name nothing renders any more would
	// pass this forever without proving the Engagement screen is gone.
	await expect(page.getByRole('heading', { name: 'Your care' })).toHaveCount(0);

	// And a fresh navigation to the Engagement is refused the same way.
	await page.goto(`/portal/engagements/${engagementId}`);
	await expect(page).toHaveURL(backToEngagement);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Your care' })).toHaveCount(0);
});

// #4416: the act lands like any other Sign out, and Back afterwards is not
// told that the session ended by itself.
test('a Client signs out of every device, and Back does not say we signed them out', async ({ page, request }) => {
	const { clientEmail, engagementId } = await seedPortalClient(request, 'Juniper Doulas');
	await Promise.all([
		portalEngagementSettled(page, engagementId),
		signInPortalClient(page, request, clientEmail)
	]);
	await page.goto(`/portal/engagements/${engagementId}/sign-in-address`);
	await expect(page.getByText(clientEmail).first()).toBeVisible();

	await page.getByRole('button', { name: 'Sign out of every device' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Sign out of every device' }).click();

	await expect(page).toHaveURL(/\/portal\/login$/);
	const signedOut = page.getByRole('status').filter({ hasText: 'Signed out of every device' });
	await expect(signedOut).toBeVisible();
	await expect(signedOut).toBeFocused();

	await page.goBack();
	await expect(page).toHaveURL(/\/portal\/login\?/);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	await expect(page.getByText(/For your security/)).toHaveCount(0);
	await expect(signedOut).toHaveCount(0);
});

// The stale-tab case from #153: two tabs share one cookie, so the second
// tab signs out against a session the first already ended. It must land on
// the portal login screen like any other sign-out, not report an error --
// the end-session endpoint is idempotent.
test('a Client second tab signing out after the first shows no error', async ({ page, request }) => {
	const { clientEmail, engagementId } = await seedPortalClient(request, 'Fernwood Doulas');

	// #854: see mountSettled.ts, and the first test's own note above.
	await Promise.all([
		portalEngagementSettled(page, engagementId),
		signInPortalClient(page, request, clientEmail)
	]);
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));

	// A second tab on the same browser context, so it carries the same
	// __session cookie -- and holds it after the first tab signs out.
	const staleTab = await openUntoldTab(page.context());
	// #854: the same wait the first tab gets -- this is the tab whose
	// sign-out the test is about, so it is the one a late refusal would
	// steer off the plain login screen it is heading for.
	await Promise.all([
		portalEngagementSettled(staleTab, engagementId),
		staleTab.goto(`/portal/engagements/${engagementId}`)
	]);
	await expect(staleTab.getByRole('button', { name: /^Your account/ }).first()).toBeVisible();

	await page.getByRole('button', { name: /^Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();
	await expect(page).toHaveURL(/\/portal\/login$/);

	await staleTab.getByRole('button', { name: /^Your account/ }).first().click();
	await staleTab.getByRole('button', { name: 'Sign out' }).first().click();

	await expect(staleTab).toHaveURL(/\/portal\/login$/);
	await expect(staleTab.getByRole('alert')).toHaveCount(0);
});
