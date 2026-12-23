import { expect, test, type Page } from '@playwright/test';
import { enterPractice } from './auth';
import { press, scanSettled, typeInto } from './keyboardWalk';
import { drainUntilMailArrives } from './outboxMail';
import { seedPortalClient, signInPortalClient } from './portalClient';
import { MAILBOX_URL } from './stack';
import { uniqueEmail } from './staffSignup';

const INVITE_SUBJECT = "You've been invited to follow someone's care online";
const MESSAGES = 'Can read and send messages, including earlier ones';

const statusOf = (page: Page, path: string) =>
	page.evaluate(async (url) => {
		const answer = await fetch(url);
		return answer.status;
	}, path);
const places = (page: Page) => page.getByRole('navigation', { name: "Pat's care" }).getByRole('link');

// #4243, ADR-0083: the Client invites one person by keyboard, that person
// signs in from the mail and reads the care and none of the money, writes a
// Message under their own name, and is out on the next request once removed.
test('A Client shares their care with one person, and takes it back', async ({ browser, page, request }) => {
	test.setTimeout(120_000);
	const { practiceId, engagementId, clientEmail, staffHeaders } = await seedPortalClient(request, 'Riverside Doulas');
	const alexEmail = uniqueEmail('alex');
	const care = `/portal/engagements/${engagementId}`;

	await signInPortalClient(page, request, clientEmail);
	await expect(page.getByRole('heading', { level: 1, name: 'Your care' })).toBeVisible();
	await page.goto(`${care}/share-care`);
	await expect(page.getByText('Your contract, your invoices and your payments')).toBeVisible();
	await scanSettled(page, 'Share your care, before anybody is invited');
	await typeInto(page, page.getByLabel('Name'), 'Alex Rivera', 'the name');
	await typeInto(page, page.getByLabel('Email address'), alexEmail, 'the address');
	await press(page, page.getByRole('button', { name: 'Send invite' }), 'Send invite');
	await expect(page.getByText(`Invite sent to ${alexEmail}`)).toBeFocused();
	await scanSettled(page, 'Share your care, with an invite out');

	const theirs = await browser.newContext();
	const staffContext = await browser.newContext();
	try {
		const alex = await theirs.newPage();
		await drainUntilMailArrives(request, 'process-outbox', alexEmail, INVITE_SUBJECT);
		await alex.goto(`${MAILBOX_URL}/inbox/${encodeURIComponent(alexEmail)}`);
		await alex.getByRole('link', { name: INVITE_SUBJECT }).click();
		await alex.getByRole('link', { name: /\/portal\/accept-support-invite#token=/ }).click();
		await expect(alex.getByRole('heading', { level: 1, name: 'Accept your invite' })).toBeVisible();
		await alex.getByRole('button', { name: 'Continue' }).click();

		await expect(alex).toHaveURL(new RegExp(`${care}$`));
		await expect(alex.getByRole('heading', { level: 1, name: "Pat's care" })).toBeVisible();
		await expect(places(alex)).toHaveText(["Pat's care", 'Birth plan']);
		await scanSettled(alex, 'the care, as the person it is shared with');
		await alex.goto(`${care}/contract`);
		await expect(alex.getByRole('heading', { name: 'Page not found' })).toBeVisible();
		expect(await statusOf(alex, `/api${care}/invoices`)).toBe(403);

		await page.reload();
		await page.getByRole('switch', { name: MESSAGES }).click();
		await expect(page.getByRole('switch', { name: MESSAGES })).toBeChecked();
		await expect(page.getByRole('switch', { name: MESSAGES })).toBeEnabled();
		await scanSettled(page, 'Share your care, with someone in');

		await alex.goto(care);
		await alex.getByRole('link', { name: 'Send a message' }).click();
		await alex.getByLabel('Message', { exact: true }).fill('We are leaving for the hospital.');
		await alex.getByRole('button', { name: 'Send', exact: true }).click();
		await expect(alex.getByRole('status').filter({ hasText: 'A reply will show here.' })).toBeVisible();
		await scanSettled(alex, 'Messages, as the person the care is shared with');

		await page.goto(`${care}/messages`);
		await expect(page.getByText(/^Alex Rivera, /).last()).toBeVisible();
		await scanSettled(page, 'Messages, as the Client, with one from the other person');

		const staff = await staffContext.newPage();
		await enterPractice(staffContext, staff, staffHeaders, practiceId);
		await staff.goto(`/practices/${practiceId}/engagements/${engagementId}`);
		await expect(staff.getByText('Can see care and Messages')).toBeVisible();
		await scanSettled(staff, 'the Engagement record, with a person the care is shared with');

		await page.goto(`${care}/share-care`);
		await page.getByRole('button', { name: 'Remove Alex' }).click();
		await expect(page.getByText('Alex Rivera removed')).toBeFocused();

		expect(await statusOf(alex, `/api${care}`)).toBe(401);
		await alex.goto(care);
		await expect(alex).toHaveURL(/\/portal\/login/);
	} finally {
		await theirs.close();
		await staffContext.close();
	}
});
