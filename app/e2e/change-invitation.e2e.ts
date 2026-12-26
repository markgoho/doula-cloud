import { readJson } from '#lib/readJson.js';
import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { bffUrl } from './bffUrl';
import { enterPractice, signIn } from './auth';
import { readStaffInviteToken } from './stack';
import { seedFoundingOwner, uniqueEmail, STAFF_PASSWORD } from './staffSignup';
import { findAnswer } from './typeToFind';

// #3762: the Owner changes what a pending invitation offers from its card,
// and the link that was already mailed joins the invitee with the change.
test('An Owner changes a pending invitation and the invitee joins with the new role and employment type', async ({
	page,
	request,
	context
}) => {
	const inviteeEmail = uniqueEmail('dana.a-long-address-for-a-narrow-card');
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const ownerHeaders = await signIn(request, API_URL, idToken);
	const invite = await request.post(bffUrl('POST /api/practices/{practiceId}/staff/invitations', { practiceId }), {
		headers: { ...ownerHeaders, 'Idempotency-Key': crypto.randomUUID() },
		data: { email: inviteeEmail, roles: ['doula'], employmentType: 'employee' }
	});
	expect(invite.ok(), `invite failed: ${invite.status()} ${await invite.text()}`).toBe(true);
	const { invitationId } = await readJson<{ invitationId: string }>(invite);
	const inviteToken = await readStaffInviteToken(request, invitationId);

	await enterPractice(context, page, ownerHeaders, practiceId);
	await page.goto(`/practices/${practiceId}/staff`);
	const card = page.getByRole('listitem').filter({ hasText: inviteeEmail });
	await expect(card).toContainText('Doula');
	await card.getByRole('link', { name: 'Change' }).click();

	await expect(page.locator('h1')).toHaveText('Change invitation');
	await page.getByRole('checkbox', { name: 'Doula' }).uncheck();
	await page.getByRole('checkbox', { name: 'Admin' }).check();
	await page.getByRole('radio', { name: 'Contractor' }).check();
	await page.getByRole('button', { name: 'Save' }).click();

	await expect(page.getByRole('status').filter({ hasText: `The invitation to ${inviteeEmail} is now Admin, contractor.` })).toBeFocused();
	await expect(card).toContainText('Admin, contractor');

	await page.goto(`/practices/${practiceId}/activity`);
	await expect(page.getByText('Invitation changed').filter({ visible: true })).toHaveCount(2);

	await context.clearCookies();
	await page.goto(`/accept-invite#token=${inviteToken}`);
	await page.getByLabel('First name').fill('Dana');
	await page.getByLabel('Last name').fill('Changed');
	await findAnswer(page, 'Find a state', 'New York');
	await page.getByLabel('Create a password').fill(STAFF_PASSWORD);
	await page.getByRole('button', { name: 'Accept invite' }).click();

	await expect(page.getByRole('status').filter({ hasText: /You're an Admin, as a contractor\./ })).toBeVisible();
});
