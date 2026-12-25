import { expect, test } from '@playwright/test';
import { API_URL } from './ports';
import { enterPractice, signIn } from './auth';
import { bffUrl } from './bffUrl';
import { typeInto, scanSettled } from './keyboardWalk';
import { seedClient, seedContractorDoula } from './portalClient';
import { seedEngagement } from './stack';
import { seedFoundingOwner } from './staffSignup';

const CALL = 'Call Robin Employed, (585) 555-0142';

// #2937: a Doula enters a number on the account screen, and the Owner calls it
// from On call's roster and from the birth.
test('An Owner can call the Doula who is on call tonight', async ({ browser, page, context, request }) => {
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const headers = await signIn(request, API_URL, idToken);
	const doula = await seedContractorDoula(request, practiceId, headers, 'Robin Employed', 'employee');
	const clientId = await seedClient(request, practiceId, headers, { givenName: 'Pat', familyName: 'Client' });
	const engagementId = seedEngagement(clientId, practiceId);
	const birth = { practiceId, engagementId };
	for (const wrote of [
		await request.put(bffUrl('PUT /api/practices/{practiceId}/engagements/{engagementId}/due-date', birth), {
			headers,
			data: { dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10) }
		}),
		await request.put(
			bffUrl('PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}', { ...birth, staffId: doula.staffId }),
			{ headers }
		)
	]) {
		expect(wrote.ok(), `${wrote.url()}: ${wrote.status()} ${await wrote.text()}`).toBe(true);
	}

	const doulaContext = await browser.newContext();
	try {
		const account = await doulaContext.newPage();
		await enterPractice(doulaContext, account, doula.headers, practiceId);
		await account.goto('/account/phone');
		await typeInto(account, account.getByLabel('Phone number'), '585 555 0142', 'the phone number');
		await account.keyboard.press('Enter');
		await expect(account.getByText('Phone number saved.')).toBeVisible();
		await expect(account.getByText('(585) 555-0142')).toBeVisible();
	} finally {
		await doulaContext.close();
	}

	await enterPractice(context, page, headers, practiceId);
	const call = page.getByRole('link', { name: CALL });
	for (const path of [`/practices/${practiceId}/on-call`, `/practices/${practiceId}/engagements/${engagementId}#on-call`]) {
		await page.setViewportSize({ width: 320, height: 800 });
		await page.goto(path);
		await expect(call).toHaveAttribute('href', 'tel:+15855550142');
		const box = await call.boundingBox();
		expect(box?.height).toBeGreaterThanOrEqual(44);
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
		await scanSettled(page, path);
	}
});
