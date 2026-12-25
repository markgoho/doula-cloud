import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL, PREVIEW_SERVER_ORIGIN } from './ports';
import { seedFoundingOwner } from './staffSignup';
import { signIn } from './auth';
import { seedContractorDoula } from './portalClient';

// #892: a Staff person deleting her own login -- ADR-0033's rule. This
// spec proves the two things unit tests cannot: that the real /account
// screen actually carries the control and the confirmation, and that the
// deletion really does end her ability to authenticate against the
// running BFF afterwards -- a redacted row in a test database is not the
// same claim as a live session cookie that stops working.

async function useSession(context: BrowserContext, headers: { Cookie: string }) {
	await context.addCookies([
		{
			name: '__session',
			value: headers.Cookie.replace('__session=', ''),
			url: PREVIEW_SERVER_ORIGIN,
			httpOnly: true,
			secure: false,
			sameSite: 'Lax'
		}
	]);
}

async function seedOwner(request: APIRequestContext, practiceName: string) {
	const { idToken, practiceId } = await seedFoundingOwner(request, { practiceName });
	const headers = await signIn(request, API_URL, idToken);
	return { practiceId, headers };
}

test('a doula deletes her own login from /account, and cannot get back in', async ({
	page,
	context,
	request
}) => {
	const { practiceId, headers: ownerHeaders } = await seedOwner(request, 'Genesee Doulas');
	const doula = await seedContractorDoula(request, practiceId, ownerHeaders);
	await useSession(context, doula.headers);

	await page.goto('/account');

	// What it destroys and what it keeps, stated before she presses
	// anything -- the AC's own requirement, on the real page.
	await expect(page.getByText(/ends your access to DoulaCloud everywhere/)).toBeVisible();
	await expect(page.getByText(/membership of every Practice you work at/).first()).toBeVisible();
	await expect(page.getByText(/Everything you did stays with the Practices/).first()).toBeVisible();

	await page.getByRole('button', { name: 'Delete your account' }).first().click();

	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('heading', { name: 'Delete your account' })).toBeVisible();
	await expect(dialog.getByText(/You cannot sign in again/)).toBeVisible();
	await dialog.getByRole('button', { name: 'Delete your account' }).click();

	// She lands signed out. The cookie she arrived with is a dead token
	// now, so the BFF refuses it rather than answering with her account.
	await expect(page).toHaveURL(/\/login$/);
	const deleted = page.getByRole('status').filter({ hasText: 'Account deleted' });
	await expect(deleted).toBeVisible();
	await expect(deleted).toBeFocused();
	await expect(page.getByText(doula.email)).toHaveCount(0);

	// #4416: Back shows neither the deleted login nor a session that ended
	// by itself.
	await page.goBack();
	await expect(page).toHaveURL(/\/login\?/);
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	await expect(page.getByText(/For your security/)).toHaveCount(0);
	await expect(deleted).toHaveCount(0);

	const afterwards = await request.get(bffUrl('GET /api/staff/session', {}), { headers: doula.headers });
	expect(afterwards.status()).toBe(401);

	// And she is off the roster, in the same act -- no Owner had to
	// remove her.
	const roster = await request.get(bffUrl('GET /api/practices/{practiceId}/staff', { practiceId }), {
		headers: ownerHeaders
	});
	expect(roster.ok()).toBe(true);
	expect(await roster.text()).not.toContain(doula.email);
});

test('a sole Owner is refused, with the practice in the way named', async ({
	page,
	context,
	request
}) => {
	const { headers } = await seedOwner(request, 'Lakeshore Birth Partners');
	await useSession(context, headers);

	await page.goto('/account');
	await page.getByRole('button', { name: 'Delete your account' }).first().click();

	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Delete your account' }).click();

	// #804: the refusal renders inside the still-open dialog, not behind
	// its backdrop -- ConfirmDialog stays open on a rejected onConfirm, and
	// this is the one call site that names why (the practices in the way).
	await expect(dialog.getByText(/only Owner of Lakeshore Birth Partners/)).toBeVisible();
	await expect(dialog).toBeVisible();
	// Still signed in, and still on the page she was on.
	await expect(page).toHaveURL(/\/account$/);
	const stillWorks = await request.get(bffUrl('GET /api/staff/session', {}), { headers });
	expect(stillWorks.ok()).toBe(true);
});
