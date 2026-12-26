import { readJson } from '#lib/readJson.js';
import { expect, test } from '@playwright/test';
import { enterPractice } from './auth';
import { bffUrl } from './bffUrl';
import { seedContractorDoula, seedPortalClient, signInPortalClient } from './portalClient';
import { openSection } from './recordSection';

// The Doula the family picks (#4289, ADR-0008), through every screen it
// reaches: Staff ask two Doulas, each says yes and that attaches nobody, the
// Client picks one in the portal, that Doula drops out, and Staff book the other.
test('a Client picks a Doula, who drops out, and Staff book the other in one press', async ({ page, request, context }) => {
	test.slow();
	const seeded = await seedPortalClient(request, 'Family Pick Doula Co');
	const { practiceId, engagementId, staffHeaders } = seeded;
	const lena = await seedContractorDoula(request, practiceId, staffHeaders, 'Lena Vasquez');
	const imani = await seedContractorDoula(request, practiceId, staffHeaders, 'Imani Brooks');
	const decidesBy = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
	const record = `/practices/${practiceId}/engagements/${engagementId}`;

	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(record);
	await openSection(page, 'Offers');
	await page.getByRole('button', { name: 'Offer to a Doula' }).click();
	await page.getByLabel('Someone already at this Practice').check();
	await page.getByLabel('Lena Vasquez').check();
	await expect(page.getByLabel('First Doula to say yes')).not.toBeChecked();
	await page.getByLabel('The Doula the family picks').check();
	await page.getByLabel('Family decides by').fill(decidesBy);
	await page.getByLabel('Fee (USD)').fill('1200');
	await page.getByLabel('Town or neighborhood').fill('Brighton');
	await page.getByLabel('Due date', { exact: true }).fill('2027-03-14');
	await page.getByRole('button', { name: 'Send Offer' }).click();
	await expect(page.getByText('Offer sent to Lena Vasquez.')).toBeVisible();

	// The second Offer carries the answer and does not ask again.
	await page.getByRole('button', { name: 'Offer to a Doula' }).click();
	const form = page.getByRole('dialog', { name: 'Offer to a Doula' });
	await page.getByLabel('Someone already at this Practice').check();
	await page.getByLabel('Imani Brooks').check();
	await expect(form.getByText('The Doula the family picks')).toBeVisible();
	await expect(form.getByRole('group', { name: 'How is the Doula chosen?' })).toHaveCount(0);
	await page.getByLabel('Fee (USD)').fill('1150');
	await page.getByLabel('Town or neighborhood').fill('Brighton');
	await page.getByLabel('Due date', { exact: true }).fill('2027-03-14');
	await page.getByRole('button', { name: 'Send Offer' }).click();
	await expect(page.getByText('Offer sent to Imani Brooks.')).toBeVisible();

	for (const doula of [lena, imani]) {
		await enterPractice(context, page, doula.headers, practiceId);
		await page.goto(`/practices/${practiceId}/offers`);
		await page.getByRole('button', { name: "I'm available" }).click();
		await expect(page.getByText('Available, not booked')).toBeVisible();
		const refused = await request.get(bffUrl('GET /api/practices/{practiceId}/engagements/{engagementId}', { practiceId, engagementId }), {
			headers: doula.headers
		});
		expect(refused.status()).toBe(404);
	}

	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(record);
	await openSection(page, 'Offers');
	await page.getByRole('button', { name: 'Show to the family: Lena Vasquez' }).click();
	await expect(page.getByRole('button', { name: 'Stop showing Lena Vasquez to the family' })).toBeVisible();
	await page.getByRole('button', { name: 'Show to the family: Imani Brooks' }).click();
	await expect(page.getByRole('button', { name: 'Stop showing Imani Brooks to the family' })).toBeVisible();
	await page.getByRole('button', { name: 'Family met Lena Vasquez' }).click();
	await page.getByLabel('Date the family met Lena').fill('2026-12-20');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Family met Dec 20')).toBeVisible();

	await context.clearCookies();
	await signInPortalClient(page, request, seeded.clientEmail);
	await page.goto(`/portal/engagements/${engagementId}`);
	await expect(page.getByRole('heading', { name: 'Pick your doula' })).toBeVisible();
	await page.getByRole('button', { name: 'Pick Lena Vasquez' }).click();
	await expect(page.getByRole('heading', { name: 'You picked Lena' })).toBeFocused();
	const portalCookies = await context.cookies();

	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(`/practices/${practiceId}`);
	const needsYou = page.getByRole('region', { name: 'Needs you' });
	await needsYou.getByRole('link', { name: 'Picked Lena Vasquez' }).click();
	await expect(page.getByRole('button', { name: 'Book Lena Vasquez' })).toBeVisible();

	await enterPractice(context, page, lena.headers, practiceId);
	const kept = await request.get(bffUrl('GET /api/practices/{practiceId}/family-picks-waiting', { practiceId }), { headers: lena.headers });
	expect(kept.status()).toBe(403);
	await page.goto(`/practices/${practiceId}/offers`);
	await page.getByRole('button', { name: 'No longer available' }).click();
	await page.getByRole('button', { name: 'No longer available' }).click();
	await expect(page.getByText('No longer available, visible to Family Pick Doula Co')).toBeVisible();

	await context.clearCookies();
	await context.addCookies(portalCookies);
	await page.goto(`/portal/engagements/${engagementId}`);
	await expect(page.getByText('Not available')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Pick Imani Brooks' })).toBeVisible();

	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(`/practices/${practiceId}`);
	await needsYou.getByRole('link', { name: 'Lena Vasquez not available' }).click();
	await page.getByRole('link', { name: 'Open Offers' }).click();
	const offers = page.getByRole('region', { name: 'Offers', exact: true });
	await expect(offers.getByRole('listitem').filter({ hasText: 'Not available' })).toContainText("Family's pick");
	await expect(page.getByRole('button', { name: 'Book Imani Brooks' })).toBeVisible();

	await context.clearCookies();
	await context.addCookies(portalCookies);
	await page.goto(`/portal/engagements/${engagementId}`);
	await page.getByRole('button', { name: 'Pick Imani Brooks' }).click();
	await expect(page.getByRole('heading', { name: 'You picked Imani' })).toBeVisible();

	await enterPractice(context, page, staffHeaders, practiceId);
	await page.goto(`/practices/${practiceId}`);
	await needsYou.getByRole('link', { name: 'Picked Imani Brooks' }).click();
	await page.getByRole('button', { name: 'Book Imani Brooks' }).click();
	await expect(page.getByText('Imani Brooks booked')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Picked Imani Brooks' })).toHaveCount(0);
	await page.goto(record);
	await openSection(page, 'Offers');
	await expect(offers.getByRole('listitem').filter({ hasText: 'Booked' })).toContainText('Imani Brooks');
	await openSection(page, 'Activity');
	await expect(page.getByRole('listitem').filter({ hasText: 'Doula booked' }).filter({ hasText: 'Imani Brooks' })).toBeVisible();
	await expect(page.getByRole('listitem').filter({ hasText: 'Doula picked by the family' }).filter({ hasText: 'Lena Vasquez' })).toBeVisible();

	const reached = await request.get(bffUrl('GET /api/practices/{practiceId}/engagements/{engagementId}', { practiceId, engagementId }), {
		headers: imani.headers
	});
	expect(reached.ok()).toBe(true);
	expect(await readJson<{ doulaPick?: unknown }>(reached)).not.toHaveProperty('doulaPick');

	await context.clearCookies();
	await context.addCookies(portalCookies);
	await page.goto(`/portal/engagements/${engagementId}`);
	await expect(page.getByRole('heading', { name: 'Your doula' })).toBeVisible();
	await expect(page.getByText('Imani Brooks').first()).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Pick your doula' })).toHaveCount(0);
});
