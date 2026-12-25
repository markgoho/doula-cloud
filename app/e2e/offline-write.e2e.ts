import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { MessageListResponse, VisitListResponse } from '../src/lib/bff.generated';
import { bffUrl } from './bffUrl';
import { typedCopies } from './device';
import { MESSAGES, setupPractice, signInOnce } from './offlinePractice';
import { openSection } from './recordSection';

const NOTE = 'Slept well, quiet morning';
const MESSAGE = 'On my way to you';

type Account = Awaited<ReturnType<typeof setupPractice>>;
const referenceOf = ({ practiceId, orla }: Account) => ({ practiceId, engagementId: orla.engagementId });

async function visitsOnServer(request: APIRequestContext, account: Account) {
	const answer = await request.get(bffUrl('GET /api/practices/{practiceId}/engagements/{engagementId}/visits', referenceOf(account)), {
		headers: account.headers
	});
	const { upcoming, items } = (await answer.json()) as VisitListResponse;
	return [...upcoming, ...items];
}

async function messagesOnServer(request: APIRequestContext, account: Account) {
	const answer = await request.get(bffUrl('GET /api/practices/{practiceId}/engagements/{engagementId}/messages', referenceOf(account)), {
		headers: account.headers
	});
	const { items } = (await answer.json()) as MessageListResponse;
	return items.filter(({ body }) => body === MESSAGE);
}

const recordOf = ({ practiceId, orla }: Account) => `/practices/${practiceId}/engagements/${orla.engagementId}`;
const visits = (page: Page) => page.getByRole('region', { name: 'Visits' });

async function writeNote(page: Page) {
	await openSection(page, 'Visits');
	await page.getByRole('button', { name: /^Change the Visit/ }).click();
	await page.getByRole('textbox', { name: 'Notes', exact: true }).fill(NOTE);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Kept on this device, not sent yet')).toBeVisible();
}

const goOnline = async (page: Page) => {
	await page.context().setOffline(false);
	await page.evaluate(() => dispatchEvent(new Event('online')));
};

test('a Message and a Visit note written with no signal are sent once it returns, once each (#1933)', async ({ page, request, context }) => {
	const account = await setupPractice(request);
	await signInOnce(page, account);
	await context.setOffline(true);
	await page.goto(recordOf(account));
	await openSection(page, 'Messages');
	await expect(page.getByText(MESSAGES.at(-1)!, { exact: true })).toBeVisible();

	await page.getByRole('textbox', { name: 'Message Orla' }).fill(MESSAGE);
	await page.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(page.getByText(MESSAGE, { exact: true })).toBeVisible();
	await writeNote(page);
	await expect(visits(page).getByText('Not sent yet', { exact: true })).toBeVisible();

	// The form's own copy goes a moment after the screen says the note is kept.
	await expect.poll(() => typedCopies(page)).toBe(2);
	await page.reload();
	await expect(visits(page).getByText(NOTE)).toBeVisible();
	await expect(page.getByRole('link', { name: '2 not sent yet' })).toBeVisible();
	expect(await typedCopies(page)).toBe(2);
	expect(await messagesOnServer(request, account)).toEqual([]);

	await goOnline(page);

	await expect(page.getByRole('link', { name: /not sent yet$/ })).toHaveCount(0);
	await expect(visits(page).getByText('Not sent yet', { exact: true })).toHaveCount(0);
	await expect(visits(page).getByText(NOTE)).toBeVisible();
	expect(await typedCopies(page)).toBe(0);
	const sent = await messagesOnServer(request, account);
	expect(sent).toHaveLength(1);
	expect(Date.parse(sent[0]!.writtenAt!)).toBeLessThan(Date.parse(sent[0]!.createdAt));
	const stored = await visitsOnServer(request, account);
	expect(stored.map(({ notes }) => notes)).toEqual([NOTE]);
});

test('a note somebody else changed first waits for a choice, and so does sign-out (#1933)', async ({ page, request, context }) => {
	const account = await setupPractice(request);
	const [visit] = await visitsOnServer(request, account);
	await signInOnce(page, account);
	await context.setOffline(true);
	await page.goto(recordOf(account));
	await writeNote(page);

	const changed = await request.patch(
		bffUrl('PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes', { ...referenceOf(account), visitId: visit!.visitId }),
		{ headers: account.headers, data: { notes: 'Woke at three' } }
	);
	expect(changed.ok(), `${changed.status()} ${await changed.text()}`).toBe(true);
	await goOnline(page);
	await page.getByRole('link', { name: 'Not sent. Choose what to do' }).click();
	await expect(page.getByText('This changed while you were offline')).toBeVisible();
	for (const words of [NOTE, 'Woke at three']) await expect(page.getByText(words)).toBeVisible();
	await page.setViewportSize({ width: 320, height: 640 });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	await page.setViewportSize({ width: 1280, height: 900 });

	const signOut = async () => {
		await page.getByRole('button', { name: /Your account/ }).first().click();
		await page.getByRole('button', { name: 'Sign out' }).first().click();
		await expect(page.getByRole('heading', { name: '1 not sent yet' })).toBeVisible();
	};
	await signOut();
	await page.getByRole('button', { name: 'Stay signed in' }).click();
	await expect(page.getByRole('button', { name: /^Save yours/ })).toBeVisible();

	await signOut();
	await page.getByRole('button', { name: 'Delete it and sign out' }).click();
	await expect(page).toHaveURL(/\/login$/);
	expect(await typedCopies(page)).toBe(0);
	const stored = await visitsOnServer(request, account);
	expect(stored.map(({ notes }) => notes)).toEqual(['Woke at three']);
});
