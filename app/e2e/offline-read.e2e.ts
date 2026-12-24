import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { signIn } from './auth';
import { bffPath, bffUrl } from './bffUrl';
import { engagementsOnDevice, readDevice, rowsOnDevice, signInThroughTheForm } from './device';
import { API_URL } from './ports';
import { seedClient } from './portalClient';
import { openSection } from './recordSection';
import { seedClientPortalUser, seedEngagement } from './stack';
import { seedFoundingOwner, uniqueEmail } from './staffSignup';

const HANDOFF_NOTE = 'Prefers the lights low';
const MESSAGES = Array.from({ length: 24 }, (_, index) => `Message number ${index + 1}`);

const visitAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
// The same day in every time zone of the United States.
visitAt.setUTCHours(17, 0, 0, 0);
const VISIT_DAY = visitAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
An Owner who is the Doula of Orla, and not of Wren, a Client of the same Practice.
*/
async function setupPractice(request: APIRequestContext) {
	const owner = await seedFoundingOwner(request);
	const { practiceId } = owner;
	const headers = await signIn(request, API_URL, owner.idToken);
	const seed = async (givenName: string) => {
		const clientId = await seedClient(request, practiceId, headers, { givenName, familyName: 'Quillfeather' });
		return { clientId, engagementId: seedEngagement(clientId, practiceId) };
	};
	const orla = await seed('Orla');
	const wren = await seed('Wren');
	// A thread takes a Message only once its Client can sign in.
	seedClientPortalUser(uniqueEmail('client'), orla.clientId);
	const reference = { practiceId, engagementId: orla.engagementId };
	const written = [
		await request.put(bffUrl('PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/me', reference), { headers }),
		await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/visits', reference), {
			headers,
			data: { scheduledAt: visitAt.toISOString() }
		}),
		await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/handoff-notes', reference), {
			headers,
			data: { body: HANDOFF_NOTE }
		})
	];
	const send = async (body: string) => {
		const sent = await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/messages', reference), {
			headers,
			data: { body }
		});
		expect(sent.ok(), `sending failed: ${sent.status()} ${await sent.text()}`).toBe(true);
	};
	for (const response of written) expect(response.ok(), `${response.url()}: ${response.status()} ${await response.text()}`).toBe(true);
	for (const body of MESSAGES) await send(body);
	return { ...owner, headers, orla, wren, send };
}

/**
Signs in and opens nothing but the Practice's first page, and waits until the
device has read ahead.
*/
async function signInOnce(page: Page, account: Awaited<ReturnType<typeof setupPractice>>) {
	await page.goto('/');
	await page.evaluate(() => navigator.serviceWorker.ready);
	const ahead = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === bffPath('GET /api/practices/{practiceId}/device-copy/records', { practiceId: account.practiceId })
	);
	await signInThroughTheForm(page, account);
	await ahead;
	await expect.poll(() => engagementsOnDevice(page)).toEqual([account.orla.engagementId]);
	await expect.poll(() => rowsOnDevice(page)).toContain('ahead');
}

const connectionProblem = (page: Page) => page.getByText('Check your connection and try again.').first();

test('with no signal a Doula opens the app and reads a Client never opened before (#1931)', async ({ page, request, context }) => {
	const account = await setupPractice(request);
	const { orla, practiceId, wren } = account;
	await signInOnce(page, account);
	const record = `/practices/${practiceId}/engagements/${orla.engagementId}`;

	await context.setOffline(true);
	await page.goto('/');

	await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}/clients$`));
	await expect(page.getByText('No signal', { exact: true })).toBeVisible();
	await expect(page.getByText(/^Saved /)).toBeVisible();
	await expect(page.getByText('1 Client on this device')).toBeVisible();
	await expect(page.getByText('Wren Quillfeather')).toHaveCount(0);
	await page.getByRole('link', { name: /Orla Quillfeather/ }).first().click();
	await expect(page.getByRole('heading', { level: 1, name: /Orla Quillfeather/ })).toBeVisible();

	await page.goto(record);
	await expect(page.getByText(MESSAGES.at(-1)!, { exact: true })).toBeVisible();
	await openSection(page, 'Visits');
	await expect(page.getByRole('region', { name: 'Visits' }).getByText(VISIT_DAY).first()).toBeVisible();

	await page.goto(`${record}/handoff`);
	await expect(page.getByText(HANDOFF_NOTE)).toBeVisible();

	for (const path of [`/practices/${practiceId}/engagements/${wren.engagementId}`, `/practices/${practiceId}/clients/${wren.clientId}`, `/practices/${practiceId}/invoices`]) {
		await page.goto(path);
		await expect(connectionProblem(page)).toBeVisible();
	}
	await expect(page.getByText('Wren')).toHaveCount(0);
	expect(await engagementsOnDevice(page)).toEqual([orla.engagementId]);
	const device = await readDevice(page);
	expect(device!.text).not.toContain(wren.engagementId);
});

test('a Message that cannot be sent stays written, and the signal brings what is new under it (#1931)', async ({ page, request, context }) => {
	const account = await setupPractice(request);
	await signInOnce(page, account);
	await context.setOffline(true);
	await page.goto(`/practices/${account.practiceId}/engagements/${account.orla.engagementId}`);
	await expect(page.getByText(MESSAGES.at(-1)!, { exact: true })).toBeVisible();

	const reply = page.getByRole('textbox', { name: 'Message Orla' });
	await reply.fill('On my way to you');
	await page.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(connectionProblem(page)).toBeVisible();
	await expect(reply).toHaveValue('On my way to you');

	await account.send('Written while the signal was gone');
	await reply.blur();
	await page.evaluate(() => scrollTo(0, 120));
	const placeOnScreen = async () => {
		const box = await page.getByRole('heading', { level: 2, name: 'Messages' }).boundingBox();
		return box!.y;
	};
	const before = await placeOnScreen();
	await context.setOffline(false);
	await page.evaluate(() => dispatchEvent(new Event('online')));

	await expect(page.getByText('Written while the signal was gone')).toBeVisible();
	await expect(page.getByText('No signal', { exact: true })).toHaveCount(0);
	await expect(reply).toHaveValue('On my way to you');
	expect(Math.abs((await placeOnScreen()) - before)).toBeLessThan(2);
});

test('with no signal the Overview starts its heading where Clients does, on a phone (#1931)', async ({ page, request, context }) => {
	const account = await setupPractice(request);
	await signInOnce(page, account);
	await page.setViewportSize({ width: 390, height: 844 });
	await context.setOffline(true);
	await page.goto('/');
	await expect(page.getByText('No signal', { exact: true })).toBeVisible();
	const top = async (name: string) => {
		const heading = page.getByRole('heading', { level: 1, name });
		await expect(heading).toBeVisible();
		const box = await heading.boundingBox();
		return Math.round(box!.y);
	};
	const expected = await top('Clients');

	await page.getByRole('link', { name: 'Overview' }).click();
	await expect.poll(() => top('Overview')).toBe(expected);
	await expect(page.getByText('No signal', { exact: true })).toBeVisible();
});
