import { parseJson } from '#lib/readJson.js';
import { expect, test } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL } from './ports';
import { seedEngagement } from './stack';
import { signIn } from './auth';
import { seedFoundingOwner, uniqueEmail } from './staffSignup';

// This test drives the real provisioning path #90 added -- invite via the
// BFF, accept through the UI, then land in the portal -- rather than
// stack.ts's seedClientPortalUser fixture, which portalClient.ts's
// seedPortalClient keeps using for specs that need a signed-in Client
// but aren't proving provisioning itself. #617: no email or password
// step any more -- the invitation is the first magic link, so accepting
// it is nothing but pressing Continue.
test('Client-portal invite -> accept -> login lands on their engagement-scoped URL', async ({
	page,
	request
}) => {
	const clientEmail = uniqueEmail('client');

	const { idToken: staffIdToken, practiceId } = await seedFoundingOwner(request);

	const staffHeaders = await signIn(request, API_URL, staffIdToken);

	const createClient = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers: staffHeaders,
		data: { givenName: 'Pat', familyName: 'Client', email: clientEmail }
	});
	const createClientBody = await createClient.text();
	expect(createClient.ok(), `create client failed: ${createClient.status()} ${createClientBody}`).toBe(
		true
	);
	const { id: clientId } = parseJson<{ id: string }>(createClientBody);
	const engagementId = seedEngagement(clientId, practiceId);

	const invite = await request.post(
		bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/portal-invite', { practiceId, engagementId }),
		{ headers: staffHeaders }
	);
	const inviteBody = await invite.text();
	expect(invite.ok(), `portal invite failed: ${invite.status()} ${inviteBody}`).toBe(true);
	const { inviteToken } = parseJson<{ inviteToken: string }>(inviteBody);

	await page.goto(`/portal/accept-invite#token=${inviteToken}`);
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));
	await expect(page.locator('h1')).toHaveText('Your care');
});
