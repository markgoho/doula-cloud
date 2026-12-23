import { readJson } from '#lib/readJson.js';
import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { bffUrl } from './bffUrl';
import { enterPractice, signIn } from './auth';
import { readStaffInviteToken } from './stack';
import { seedFoundingOwner, uniqueEmail, STAFF_PASSWORD } from './staffSignup';

// The Admin bundle -- `admin` without `owner` and without `doula` -- is
// the one role set no other spec reaches the app as (#965). Every spec that
// signs in does so as the Owner signup creates, who holds all three, and
// staff-invite-role.e2e.ts invites a Doula. Since #267 and #269 the Admin
// sits on one side of the OwnerAndAdmin/OwnerOnly line in staffauth's role
// declarations, so this walks her through the real invite and accept
// screens and asserts one screen ADR-0008 grants her and one it refuses her.
// The server-side table already carries the role rules; this is the browser
// path nothing else guards.
test('An Admin invited via the Staff invite route reaches the Credits and Staff screens and is refused an Owner-only action', async ({
	page,
	request,
	context
}) => {
	const adminEmail = uniqueEmail('admin');
	const password = STAFF_PASSWORD;

	// Fixture setup, not the seam under test (#207): the Owner side is
	// provisioned the way every other spec provisions its Practice.
	const { idToken: ownerIdToken, practiceId } = await seedFoundingOwner(request);

	const ownerHeaders = await signIn(request, API_URL, ownerIdToken);
	await enterPractice(context, page, ownerHeaders, practiceId);
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

	// The invite form opens with nothing chosen (#1912): tick Admin alone,
	// so the role plumbing is what decides the membership.
	await page.goto(`/practices/${practiceId}/invite`);
	await page.getByLabel('Email address').fill(adminEmail);
	await page.getByRole('checkbox', { name: 'Admin' }).check();
	await page.getByRole('radio', { name: 'Employee' }).check();
	const [inviteResponse] = await Promise.all([
		page.waitForResponse((response) => response.url().endsWith('/staff/invitations') && response.request().method() === 'POST'),
		page.getByRole('button', { name: 'Send invite' }).click()
	]);
	expect(inviteResponse.ok(), `invite send failed: ${inviteResponse.status()}`).toBe(true);
	expect((inviteResponse.request().postDataJSON() as { roles: string[] }).roles).toEqual(['admin']);
	const { invitationId } = await readJson<{ invitationId: string }>(inviteResponse);
	await expect(
		page.getByText(`Invited. An email with a link to join is on its way to ${adminEmail}.`)
	).toBeVisible();

	// readStaffInviteToken (stack.ts) reads the token off the pending outbox
	// row, or the sandbox mailbox if a parallel spec's drain mailed it first
	// (#827).
	const inviteToken = await readStaffInviteToken(request, invitationId);

	// Accepting is walked through the real screen (#2238): a brand-new
	// person, asked everything on the one screen.
	await page.goto(`/accept-invite#token=${inviteToken}`);
	await page.getByLabel('First name').fill('Avery');
	await page.getByLabel('Last name').fill('Admin');
	await page.getByLabel('Which state do you work from?').selectOption('New York');
	await page.getByLabel('Create a password').fill(password);
	await page.getByRole('button', { name: 'Accept invite' }).click();

	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));
	await expect(page.locator('h1')).toHaveText('Overview');

	// Still signed in as the Admin. The Staff roster is OwnerAndAdmin, and
	// her own card carries exactly the role that was selected: Admin, and
	// neither Owner nor Doula.
	await page.goto(`/practices/${practiceId}/staff`);
	const ownCard = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Avery Admin' }) });
	await expect(ownCard).toBeVisible();
	await expect(ownCard).toContainText('Admin');
	await expect(ownCard).not.toContainText('Owner');
	await expect(ownCard).not.toContainText('Doula');

	// The Credits screen is OwnerAndAdmin too (#272): a Doula meets the
	// refusal screen there, the Admin reads the Practice's balance.
	await page.goto(`/practices/${practiceId}/settings/credits`);
	await expect(page.locator('dl', { has: page.getByText('Credit balance') })).toContainText('3');
	await expect(page.getByText('Welcome credits', { exact: true }).filter({ visible: true }).first()).toBeVisible();

	// The invite send is Owner-only: the screen that just worked for Jamie
	// tells Avery who can (#4167), and the route itself refuses her session
	// with the sentence its OwnerOnly declaration names (#1031).
	await page.goto(`/practices/${practiceId}/invite`);
	await expect(page.getByText('Only a Practice owner can invite a Staff member.')).toBeVisible();
	await expect(page.getByLabel('Email address')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Send invite' })).toHaveCount(0);

	const cookies = await context.cookies();
	const session = cookies.find((cookie) => cookie.name === '__session')?.value;
	const refused = await request.post(bffUrl('POST /api/practices/{practiceId}/staff/invitations', { practiceId }), {
		headers: { Cookie: `__session=${session}`, 'Idempotency-Key': crypto.randomUUID() },
		data: { email: uniqueEmail('someone-else'), roles: ['doula'], employmentType: 'employee' }
	});
	expect(refused.status()).toBe(403);
	expect(await refused.text()).toContain('You need to be an owner of this Practice to do that.');
});
