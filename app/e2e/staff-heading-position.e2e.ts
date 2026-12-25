import { defined } from '../src/testing/defined';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { enterPractice } from './auth';
import { seedPortalClient, signInPortalClient } from './portalClient';
import { seedSignedContract } from './stack';

/*
 * ADR-0077: the heading of every page the nav leads to starts at one
 * place, so a person moving between places sees the heading stay put.
 * Every destination the nav offers is read from the nav itself, so a
 * place added to it is held to the same position without this spec
 * being told.
 */

const CONTINUUM = [
	{ name: 'a wide window', width: 1440, height: 900 },
	{ name: 'a phone', width: 390, height: 844 }
] as const;

async function headingOrigin(page: Page): Promise<{ x: number; y: number }> {
	const main = page.getByRole('main');
	await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);
	const heading = main.getByRole('heading', { level: 1 }).first();
	let origin = { x: 0, y: 0 };
	await expect(async () => {
		await expect(heading).toBeVisible();
		const box = await heading.boundingBox();
		expect(box, 'The page heading has no box').not.toBeNull();
		origin = { x: Math.round(box!.x), y: Math.round(box!.y) };
	}).toPass();
	return origin;
}

async function navHrefs(page: Page): Promise<string[]> {
	const nav = page.getByRole('navigation', { name: 'Practice' });
	await expect(nav.getByRole('link').first()).toBeVisible();
	const hrefs = await nav.getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
	if (await page.getByRole('button', { name: 'More', exact: true }).isVisible()) {
		await page.getByRole('button', { name: 'More', exact: true }).click();
		const more = await page
			.getByRole('dialog', { name: 'More' })
			.getByRole('link')
			.evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
		await page.keyboard.press('Escape');
		hrefs.push(...more);
	}
	return [...new Set(hrefs)].filter((href) => href.startsWith('/practices/'));
}

for (const { name, width, height } of CONTINUUM) {
	test(`every nav page starts its heading at one place, in ${name}`, async ({ page, request, context }) => {
		const { staffHeaders: headers, practiceId } = await seedPortalClient(request, 'Riverside Doulas');
		await page.setViewportSize({ width, height });
		await enterPractice(context, page, headers, practiceId);
		await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

		const hrefs = await navHrefs(page);
		expect(hrefs.length).toBeGreaterThanOrEqual(5);

		const [firstHref, ...otherHrefs] = hrefs;
		await page.goto(defined(firstHref));
		const expected = await headingOrigin(page);
		for (const href of otherHrefs) {
			await page.goto(href);
			expect(await headingOrigin(page), `${href} against ${firstHref}`).toEqual(expected);
		}
	});
}

function lineOf(target: Locator): Promise<number> {
	return target.evaluate((element) => {
		const { top, height } = element.getBoundingClientRect();
		return top + height / 2;
	});
}

test("the logo, the page's heading and the panel's header sit on one line in a wide window", async ({ page, request, context }) => {
	const { staffHeaders: headers, practiceId, engagementId } = await seedPortalClient(request, 'Riverside Doulas');
	seedSignedContract(engagementId);
	await page.setViewportSize({ width: 1440, height: 900 });
	await enterPractice(context, page, headers, practiceId);
	await page.goto(`/practices/${practiceId}/contracts`);
	const panelHeading = page.getByRole('heading', { level: 2, name: 'Pat Client' });
	await expect(panelHeading).toBeVisible();
	await headingOrigin(page);

	const logo = await lineOf(page.getByRole('banner').getByText('DoulaCloud', { exact: true }));
	const title = await lineOf(page.getByRole('heading', { level: 1 }));
	// The name and the line under it stand on the row as one.
	const panel = await lineOf(panelHeading.locator('xpath=../..'));
	expect(Math.abs(title - logo)).toBeLessThanOrEqual(1);
	expect(Math.abs(panel - logo)).toBeLessThanOrEqual(1);
});

test("the Practice's name and the page's heading sit on one line in the Client portal", async ({ page, request }) => {
	const { engagementId, clientEmail } = await seedPortalClient(request, 'Riverside Doulas');
	await page.setViewportSize({ width: 1440, height: 900 });
	await signInPortalClient(page, request, clientEmail);
	for (const place of ['', '/contract', '/invoices', '/account']) {
		await page.goto(`/portal/engagements/${engagementId}${place}`);
		await headingOrigin(page);
		const name = await lineOf(page.getByRole('link', { name: /^Riverside Doulas/ }));
		const title = await lineOf(page.getByRole('heading', { level: 1 }));
		expect(Math.abs(title - name)).toBeLessThanOrEqual(1);
	}
});
