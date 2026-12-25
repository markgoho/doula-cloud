import { expect, test } from '@playwright/test';
import { signIn } from './auth';
import { bffUrl } from './bffUrl';
import { signInThroughTheForm, typedCopies } from './device';
import { API_URL } from './ports';
import { seedClient } from './portalClient';
import { openSection } from './recordSection';
import { seedEngagement } from './stack';
import { seedFoundingOwner } from './staffSignup';

// #1934, ADR-0059: a half-typed Client comes back after a reload of the tab, is
// not readable on the device, and is gone once the person has signed out.
test('A half-typed Client survives a reload and not a sign-out', async ({ page, request }) => {
	const owner = await seedFoundingOwner(request);
	const intake = `/practices/${owner.practiceId}/clients/new/name`;
	const givenName = page.getByLabel('Given name');
	await signInThroughTheForm(page, owner);
	await page.goto(intake);
	await givenName.fill('Quillfeather');
	await expect.poll(() => typedCopies(page)).toBe(1);

	expect(await page.evaluate(() => JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage)]))).not.toContain('Quillfeather');
	await page.reload();
	await expect(givenName).toHaveValue('Quillfeather');

	await page.getByRole('button', { name: /Your account/ }).first().click();
	await page.getByRole('button', { name: 'Sign out' }).first().click();
	await expect(page).toHaveURL(/\/login$/);
	expect(await typedCopies(page)).toBe(0);

	await signInThroughTheForm(page, owner);
	await page.goto(intake);
	await expect(givenName).toHaveValue('');
});

// #1715: the service keeps the form for the person who typed it.
test('A half-typed Client survives a closed tab, on another device', async ({ page, request, browser }) => {
	const owner = await seedFoundingOwner(request);
	await signInThroughTheForm(page, owner);
	await page.goto(`/practices/${owner.practiceId}/clients/new/name`);
	await page.getByLabel('Given name').fill('Quillfeather');
	await page.getByLabel('Phone number (optional)').fill('585');
	await expect(page.getByText('Draft kept on your Clients list')).toBeVisible();
	await page.close();

	const phone = await browser.newContext({ viewport: { width: 320, height: 640 } });
	const there = await phone.newPage();
	await signInThroughTheForm(there, owner);
	await there.goto(`/practices/${owner.practiceId}/clients`);
	await expect(there.getByRole('heading', { name: 'Not saved yet' })).toBeVisible();
	await there.getByRole('link', { name: 'Quillfeather' }).click();
	await expect(there.getByLabel('Given name')).toHaveValue('Quillfeather');
	await expect(there.getByLabel('Phone number (optional)')).toHaveValue('585');

	await there.getByLabel('Phone number (optional)').fill('585 555 0142');
	await there.getByRole('button', { name: 'Save and continue' }).click();
	await expect(there).toHaveURL(/engagement-requests\/new$/);
	await there.goto(`/practices/${owner.practiceId}/clients?care=nowork`);
	await expect(there.getByRole('link', { name: 'Quillfeather' })).toHaveCount(1);
	await expect(there.getByRole('heading', { name: 'Not saved yet' })).toBeHidden();
	await phone.close();
});

// #1936, and the cases #4520 left to it: the page is loaded again in each, so
// what was typed in memory is gone, and only the same person gets it back.
test('A half-typed Visit note survives a reload, and a session that ends by itself', async ({ page, request, context }) => {
	const owner = await seedFoundingOwner(request);
	const headers = await signIn(request, API_URL, owner.idToken);
	const clientId = await seedClient(request, owner.practiceId, headers, { givenName: 'Orla', familyName: 'Quillfeather' });
	const engagementId = seedEngagement(clientId, owner.practiceId);
	const reference = { practiceId: owner.practiceId, engagementId };
	const planned = await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/visits', reference), {
		headers,
		data: { scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() }
	});
	expect(planned.ok(), `${planned.status()} ${await planned.text()}`).toBe(true);

	const record = `/practices/${owner.practiceId}/engagements/${engagementId}`;
	const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
	const change = page.getByRole('button', { name: /^Change the Visit/ });
	await signInThroughTheForm(page, owner);
	await page.goto(record);
	await openSection(page, 'Visits');
	await change.click();
	await notes.fill('Half typed');
	await expect.poll(() => typedCopies(page)).toBe(1);

	await page.reload();
	await change.click();
	await expect(notes).toHaveValue('Half typed');

	await context.clearCookies();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page).toHaveURL(/\/login/);
	await page.getByLabel('Email address').fill(owner.email);
	await page.getByLabel('Password').fill(owner.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(new RegExp(engagementId));
	await change.click();
	await expect(notes).toHaveValue('Half typed');

	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Half typed')).toBeVisible();
	await expect.poll(() => typedCopies(page)).toBe(0);
});
