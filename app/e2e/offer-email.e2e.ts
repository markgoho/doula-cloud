import { expect, test, type APIRequestContext, type BrowserContext, type Page, type Request } from '@playwright/test';
import { defined } from '../src/testing/defined';
import { signIn } from './auth';
import { bffPath, bffUrl } from './bffUrl';
import { drainUntilMailArrives } from './outboxMail';
import { seedClient } from './portalClient';
import { API_URL } from './ports';
import { MAILBOX_DOMAIN, MAILBOX_URL, seedEngagement } from './stack';
import { seedFoundingOwner, STAFF_PASSWORD, uniqueEmail } from './staffSignup';
import { findAnswer } from './typeToFind';

const OFFER_SUBJECT = "You've been offered work on DoulaCloud";

interface EmailedOffer {
	practiceId: string;
	offerId: string;
	token: string;
	/**
	 * Every request the browser makes from before the link is opened.
	 */
	requests: Request[];
}

/**
 * Sends an Offer to a new address, opens its email in the browser, follows the
 * link, reloads, and opens the Offer with the emailed code.
 */
async function openEmailedOffer(page: Page, context: BrowserContext, request: APIRequestContext): Promise<EmailedOffer> {
	const { idToken, practiceId } = await seedFoundingOwner(request);
	const headers = await signIn(request, API_URL, idToken);
	const clientId = await seedClient(request, practiceId, headers, { givenName: 'Rosa', familyName: 'Martinez' });
	const engagementId = seedEngagement(clientId, practiceId);
	const address = uniqueEmail('offered', MAILBOX_DOMAIN);

	const sent = await request.post(
		bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/offers', { practiceId, engagementId }),
		{
			headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() },
			data: { email: address, amountCents: 45_000, clientFirstInitial: 'R', clientArea: 'North side', dueDate: '2027-01-04', getsWork: 'first_yes' }
		}
	);
	expect(sent.ok(), `send Offer failed: ${sent.status()} ${await sent.text()}`).toBe(true);

	const mail = await drainUntilMailArrives(request, 'process-offer-outbox', address, OFFER_SUBJECT);
	const [, offerId, token] = defined(/\/offers\/([^\s#]+)#token=(\S+)/.exec(mail.text) ?? undefined);
	const [, code] = defined(/Your access code is (\d{6})\./.exec(mail.text) ?? undefined);

	const requests: Request[] = [];
	context.on('request', (sentRequest) => {
		requests.push(sentRequest);
	});

	await page.goto(`${MAILBOX_URL}/inbox/${encodeURIComponent(address)}/${mail.id}`);
	await page.getByRole('link', { name: /\/offers\/.+#token=/ }).click();
	await expect(page.getByLabel('Access code')).toBeVisible();
	await expectNoTokenInAddress(page);

	await page.reload();
	await page.getByLabel('Access code').fill(defined(code));
	await page.getByRole('button', { name: 'Open offer' }).click();
	await expect(page.getByText('North side')).toBeVisible();

	return { practiceId, offerId: defined(offerId), token: defined(token), requests };
}

async function expectNoTokenInAddress(page: Page): Promise<void> {
	await expect(page).not.toHaveURL(/[#?&]token/);
}

async function expectTokenForgotten(page: Page, token: string): Promise<void> {
	await expect.poll(() => page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)))).not.toContain(token);
}

/**
 * The token went to the BFF in a body, and no request named it in its URL.
 */
function expectTokenOnlyInBodies(requests: Request[], token: string, path: string): void {
	const sent = requests.find((candidate) => candidate.url().endsWith(path));
	expect(sent?.postData(), `${path} was sent with the token in its body`).toContain(token);
	expect(requests.map((candidate) => candidate.url()).filter((url) => url.includes(token))).toEqual([]);
}

test('A new Doula opens an emailed Offer, joins and accepts it, and the tab forgets the token', async ({ page, context, request }) => {
	const { practiceId, token, requests } = await openEmailedOffer(page, context, request);

	await page.getByRole('link', { name: 'Join and accept' }).click();
	await expect(page.getByLabel('Create a password')).toBeVisible();
	await expectNoTokenInAddress(page);
	await page.getByLabel('First name').fill('Robin');
	await page.getByLabel('Last name').fill('Doula');
	await findAnswer(page, 'Find a state', 'New York');
	await page.getByLabel('Create a password').fill(STAFF_PASSWORD);
	await page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));
	await expectTokenForgotten(page, token);

	await page.goto(`/practices/${practiceId}/offers`);
	await page.getByRole('button', { name: 'Accept' }).click();
	await expect(page.getByRole('region', { name: 'Your work', exact: true })).toBeVisible();

	await expectTokenForgotten(page, token);
	expectTokenOnlyInBodies(requests, token, bffPath('POST /api/staff/accept-invite', {}));
});

test('A person declines an emailed Offer without joining, and the tab forgets the token', async ({ page, context, request }) => {
	const { offerId, token, requests } = await openEmailedOffer(page, context, request);

	await page.getByRole('button', { name: 'Decline', exact: true }).click();
	await page.getByLabel('Reason (optional)').fill('I am away that week');
	await page.getByRole('button', { name: 'Decline offer' }).click();
	await expect(page.getByText('Declined', { exact: true })).toBeVisible();

	await expectNoTokenInAddress(page);
	await expectTokenForgotten(page, token);
	expectTokenOnlyInBodies(requests, token, bffPath('POST /api/offers/{offerId}/decline', { offerId }));

	await page.reload();
	await expect(page.getByText('This link has expired or was already used.')).toBeVisible();
});
