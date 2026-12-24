import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, expect, test, type APIRequestContext } from '@playwright/test';
import { signIn } from './auth';
import { bffPath, bffUrl } from './bffUrl';
import { engagementsOnDevice, readDevice, rowsOnDevice, signInThroughTheForm } from './device';
import { API_URL } from './ports';
import { seedClient, seedPortalClient, signInPortalClient } from './portalClient';
import { eraseClientRecord, seedEngagement } from './stack';
import { seedFoundingOwner } from './staffSignup';

const FAMILY_NAME = 'Quillfeather';
const NOT_ENCRYPTED = 'Plainwrittenmarker';

/**
An Owner who is the Doula of two Clients, both named Quillfeather.
*/
async function seedDoulaWithTwoClients(request: APIRequestContext) {
	const owner = await seedFoundingOwner(request);
	const { practiceId } = owner;
	const headers = await signIn(request, API_URL, owner.idToken);
	const engagements: { clientId: string; engagementId: string }[] = [];
	for (const givenName of ['Orla', 'Wren']) {
		const clientId = await seedClient(request, practiceId, headers, { givenName, familyName: FAMILY_NAME });
		const engagementId = seedEngagement(clientId, practiceId);
		const attached = await request.put(
			bffUrl('PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/me', { practiceId, engagementId }),
			{ headers }
		);
		expect(attached.ok(), `attach failed: ${attached.status()} ${await attached.text()}`).toBe(true);
		engagements.push({ clientId, engagementId });
	}
	return { ...owner, headers, engagements };
}

function filesHolding(directory: string, text: string): string[] {
	return readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.join(entry.parentPath, entry.name))
		.filter((file) => {
			const bytes = readFileSync(file);
			return bytes.includes(text) || bytes.includes(Buffer.from(text, 'utf16le'));
		});
}

test('a Doula’s Clients are on the device with no name to read, follow the BFF, and go at sign-out in every tab (#1930)', async ({
	page,
	request,
	context
}) => {
	const { engagements, headers, practiceId, staffId, ...account } = await seedDoulaWithTwoClients(request);
	const [first, second] = engagements;
	await signInThroughTheForm(page, { ...account, practiceId });

	const both = engagements.map(({ engagementId }) => engagementId).toSorted((a, b) => a.localeCompare(b));
	await expect.poll(() => engagementsOnDevice(page)).toEqual(both);
	const device = await readDevice(page);
	expect(device!.text).toContain(first!.engagementId);
	expect(device!.text).not.toContain(FAMILY_NAME);
	expect(device!.text).not.toContain('Orla');

	const ended = await request.delete(
		bffUrl('DELETE /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}', {
			practiceId,
			engagementId: first!.engagementId,
			staffId
		}),
		{ headers }
	);
	expect(ended.ok(), `ending the attachment failed: ${ended.status()} ${await ended.text()}`).toBe(true);
	await page.reload();
	await expect.poll(() => engagementsOnDevice(page)).toEqual([second!.engagementId]);

	const otherTab = await context.newPage();
	await otherTab.goto(`/practices/${practiceId}`);
	await expect(otherTab.getByRole('button', { name: /Your account/ }).first()).toBeVisible();
	expect(await engagementsOnDevice(otherTab)).toEqual([second!.engagementId]);
	await page.getByRole('button', { name: /Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();
	await expect(page).toHaveURL(/\/login$/);

	expect(await rowsOnDevice(page)).toEqual([]);
	expect(await rowsOnDevice(otherTab)).toEqual([]);
	const secret = await otherTab.evaluate(() => document.cookie);
	expect(secret).not.toContain('__Host-device');
});

test('an erased Client leaves the device at the next sync, and an ended session leaves nothing with no signal (#1930)', async ({
	page,
	request,
	context
}) => {
	const { engagements, practiceId, staffId, ...account } = await seedDoulaWithTwoClients(request);
	const [first, second] = engagements;
	await page.goto('/');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await signInThroughTheForm(page, { ...account, practiceId });
	await expect.poll(() => engagementsOnDevice(page)).toHaveLength(2);

	eraseClientRecord(practiceId, first!.clientId, staffId, { daysAgo: 0, time: '00:01' });
	const synced = page.waitForResponse(
		(response) => new URL(response.url()).pathname === bffPath('GET /api/practices/{practiceId}/device-copy', { practiceId })
	);
	await page.evaluate(() => dispatchEvent(new Event('online')));
	await synced;
	await expect.poll(() => engagementsOnDevice(page)).toEqual([second!.engagementId]);
	const afterErasure = await readDevice(page);
	expect(afterErasure!.text).not.toContain(first!.engagementId);

	await context.setOffline(true);
	await context.clearCookies({ name: '__Host-device' });
	await page.reload();
	await expect.poll(() => rowsOnDevice(page)).toEqual([]);
});

test('the browser’s own files hold no Client name from the device’s copy (#1930)', async ({ request }) => {
	const account = await seedDoulaWithTwoClients(request);
	const profile = mkdtempSync(path.join(tmpdir(), 'device-copy-'));
	try {
		const context = await chromium.launchPersistentContext(profile);
		const page = await context.newPage();
		await signInThroughTheForm(page, account);
		await expect.poll(() => engagementsOnDevice(page)).toHaveLength(2);
		await page.evaluate(
			(marker) =>
				new Promise<void>((resolve, reject) => {
					const opening = indexedDB.open('not-encrypted', 1);
					opening.addEventListener('upgradeneeded', () => {
						opening.result.createObjectStore('rows').put({ name: marker }, 'one');
					});
					opening.addEventListener('success', () => {
						opening.result.close();
						resolve();
					});
					opening.addEventListener('error', () => reject(new Error('IndexedDB refused')));
				}),
			NOT_ENCRYPTED
		);
		await context.close();

		const stores = readdirSync(profile, { recursive: true, withFileTypes: true }).filter(
			(entry) => entry.isDirectory() && entry.name === 'IndexedDB'
		);
		expect(stores).toHaveLength(1);
		const directory = path.join(stores[0]!.parentPath, 'IndexedDB');
		expect(filesHolding(directory, NOT_ENCRYPTED)).not.toEqual([]);
		expect(filesHolding(directory, account.engagements[0]!.engagementId)).not.toEqual([]);
		expect(filesHolding(directory, FAMILY_NAME)).toEqual([]);
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
});

test('a Client using the portal leaves no store on the device (#1930)', async ({ page, request }) => {
	const { clientEmail, engagementId } = await seedPortalClient(request, 'Fernbank Doulas');
	await signInPortalClient(page, request, clientEmail);
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));
	await page.getByRole('link', { name: 'Messages' }).first().click();
	await expect(page.getByText('No messages yet.')).toBeVisible();

	expect(await readDevice(page)).toBeUndefined();
	const kept = await page.evaluate(() => ({ local: JSON.stringify(localStorage), cookie: document.cookie }));
	expect(kept.local).not.toContain('Pat');
	expect(kept.cookie).not.toContain('__Host-device');
});
