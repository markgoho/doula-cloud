import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { signIn } from './auth';
import { bffPath, bffUrl } from './bffUrl';
import { engagementsOnDevice, rowsOnDevice, signInThroughTheForm } from './device';
import { API_URL } from './ports';
import { seedClient } from './portalClient';
import { seedClientPortalUser, seedEngagement } from './stack';
import { seedFoundingOwner, uniqueEmail } from './staffSignup';

export const HANDOFF_NOTE = 'Prefers the lights low';
export const MESSAGES = Array.from({ length: 24 }, (_, index) => `Message number ${index + 1}`);

// The same day in every time zone of the United States.
const visitAt = new Date(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).setUTCHours(17, 0, 0, 0));
export const VISIT_DAY = visitAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
An Owner who is the Doula of Orla, and not of Wren, a Client of the same Practice.
*/
export async function setupPractice(request: APIRequestContext) {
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
export async function signInOnce(page: Page, account: Awaited<ReturnType<typeof setupPractice>>) {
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
