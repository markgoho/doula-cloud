import { expect, test } from '@playwright/test';
import { enterPractice } from './auth';
import { press, scanSettled, typeInto } from './keyboardWalk';
import { seedPortalClient, signInPortalClient } from './portalClient';

// #3933: the Owner sets the number by keyboard, the Client reads it on the
// portal home and in Messages, and still has it with no signal after a send.
test('A Client can call the number the Practice set, with no signal too', async ({ browser, page, context, request }) => {
	const practice = await seedPortalClient(request, 'Riverside Doulas');
	const { practiceId, engagementId, clientEmail, staffHeaders } = practice;

	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(`/practices/${practiceId}/settings/urgent-calls`);
	const phone = page.getByLabel('Phone number for urgent calls');
	await expect(phone).toHaveValue('');
	await typeInto(page, phone, '585 555 0142', 'the phone number');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('link', { name: 'Enter when to call this number' })).toBeVisible();
	await typeInto(page, page.getByLabel('When to call it'), 'Labor, or bleeding', 'the line');
	await press(page, page.getByRole('button', { name: 'Save' }), 'Save');
	await expect(page.getByText('Number saved.')).toBeVisible();
	await scanSettled(page, 'Urgent calls settings');

	const clientContext = await browser.newContext();
	try {
		const portal = await clientContext.newPage();
		await signInPortalClient(portal, request, clientEmail);
		await portal.goto(`/portal/engagements/${engagementId}`);
		const call = portal.getByRole('link', { name: 'Call (585) 555-0142' });
		await expect(call).toHaveAttribute('href', 'tel:+15855550142');
		await expect(portal.getByText('Labor, or bleeding')).toBeVisible();
		await expect(portal.getByRole('link', { name: 'In an emergency, call 911' })).toHaveAttribute('href', 'tel:911');
		await scanSettled(portal, 'the portal home with a number for urgent calls');

		await portal.getByRole('link', { name: 'Send a message' }).click();
		await expect(call).toBeVisible();
		await portal.getByLabel('Message', { exact: true }).fill('Is it normal that my ankles are this swollen?');
		await portal.getByRole('button', { name: 'Send', exact: true }).click();
		await expect(portal.getByRole('status').filter({ hasText: 'A reply will show here.' })).toBeVisible();
		await scanSettled(portal, 'Messages with a number for urgent calls');

		await clientContext.setOffline(true);
		await portal.goBack();
		await expect(portal.getByRole('heading', { level: 1, name: 'Your care' })).toBeVisible();
		await expect(call).toBeVisible();
	} finally {
		await clientContext.close();
	}
});
