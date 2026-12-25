import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { openMagicLink, seedPortalClient } from './portalClient';
import { seedEngagement } from './stack';

// #1558: every Portal screen carries the link to the Privacy Policy, in
// the same footer, and the link is complete and usable at every width the
// Portal is read at -- a desktop window, the 320px conformance floor
// (ADR-0024), and a narrow column of a Practice's own website, which is
// the one place the Portal is read inside someone else's page.
//
// The walk signs a Client in through the real magic link, so the first
// sign-in screen is walked too, before its Continue is pressed.

const PRIVACY_URL = 'https://doula.cloud/privacy';
const LINK_NAME = 'Privacy Policy (opens in new tab)';

type Surface = Page | FrameLocator;

async function expectPrivacyLink(surface: Surface, where: string): Promise<void> {
	const link = surface.getByRole('contentinfo').getByRole('link', { name: LINK_NAME });
	await expect(link, `${where}: no Privacy Policy link`).toBeVisible();
	await expect(link).toHaveAttribute('href', PRIVACY_URL);
	await expect(link).toHaveAttribute('target', '_blank');
	// Its own text says so, not only its accessible name.
	await expect(link).toHaveText(LINK_NAME);
	// The brief's Density rule: no hit target under 44px, at any width.
	const box = await link.boundingBox();
	expect(box?.height ?? 0, `${where}: the link's hit target is under 44px`).toBeGreaterThanOrEqual(44);
	// ADR-0053: a notice. Nothing in the footer asks her to agree.
	await expect(surface.getByRole('contentinfo').getByRole('checkbox')).toHaveCount(0);
	await expect(surface.getByRole('contentinfo').getByRole('button')).toHaveCount(0);
}

async function expectNoSidewaysScroll(page: Page, where: string): Promise<void> {
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	expect(scrollWidth, `${where} scrolls sideways`).toBeLessThanOrEqual(clientWidth);
}

function portalScreens(engagementId: string): string[] {
	const hub = `/portal/engagements/${engagementId}`;
	return [
		hub,
		`${hub}/messages`,
		`${hub}/birth-plan`,
		`${hub}/contract`,
		`${hub}/account`,
		`${hub}/notifications`,
		`${hub}/invoices`,
		`${hub}/sign-in-address`,
		`${hub}/sign-in-address/change`
	];
}

// The screens a Client reaches with no session. Without a token, the
// invitation and confirmation screens draw their own refusal, which is
// still a Portal screen she can land on.
const SIGNED_OUT_SCREENS = ['/portal/login', '/portal/accept-invite', '/portal/confirm-sign-in-address'];

// `width` names the pass in failure messages and in the seeded Practice's
// name. It sets no viewport: the wide pass runs at Playwright's default,
// and the narrow pass pins 320px, the one width ADR-0025 names.
async function walk(page: Page, request: Parameters<typeof seedPortalClient>[0], width: string): Promise<void> {
	for (const path of SIGNED_OUT_SCREENS) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expectPrivacyLink(page, `${path} at ${width}`);
		await expectNoSidewaysScroll(page, `${path} at ${width}`);
	}

	const { engagementId, clientEmail, clientId, practiceId } = await seedPortalClient(
		request,
		`Riverside Doulas ${width}`
	);
	await openMagicLink(page, request, clientEmail);
	await expectPrivacyLink(page, `the first sign-in screen at ${width}`);
	await expectNoSidewaysScroll(page, `the first sign-in screen at ${width}`);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));

	for (const path of portalScreens(engagementId)) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
		await expectPrivacyLink(page, `${path} at ${width}`);
		await expectNoSidewaysScroll(page, `${path} at ${width}`);
	}

	// `/` is the portal picker once the Client has two Engagements: a
	// Portal screen outside `/portal`, drawn by the signed-out shell.
	seedEngagement(clientId, practiceId);
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: /Riverside Doulas/ })).toHaveCount(2);
	await expectPrivacyLink(page, `the portal picker at / at ${width}`);
	await expectNoSidewaysScroll(page, `the portal picker at / at ${width}`);
}

test('every Portal screen carries the Privacy Policy link in its footer', async ({ page, request }) => {
	await walk(page, request, 'the default width');
});

test.describe('at 320px', () => {
	test.use({ viewport: { width: 320, height: 640 } });

	test('every Portal screen carries the Privacy Policy link in its footer', async ({ page, request }) => {
		await walk(page, request, '320px');
	});
});

// The column is the 320px floor itself (ADR-0024): narrower than that is
// not a width the Portal commits to.
const COLUMN_WIDTH = 320;

/*
 * A Practice's own website, with the Portal in a narrow sidebar column
 * beside the site's own content. The host page is drawn on the app's own
 * origin so the frame keeps the Client's session, and over a plain file
 * there rather than a page of the app, whose policy lets it frame only Stripe.
 */
async function expectFitsInColumn(page: Page, path: string): Promise<void> {
	await page.goto('/robots.txt');
	await page.evaluate(
		({ source, width }) => {
			document.body.innerHTML = `
				<div style="display:flex;gap:24px;padding:16px">
					<article style="flex:1"><h2>About our practice</h2></article>
					<aside style="inline-size:${width}px;flex:none">
						<iframe title="Client portal" src="${source}" style="inline-size:100%;block-size:760px;border:0"></iframe>
					</aside>
				</div>`;
		},
		{ source: path, width: COLUMN_WIDTH }
	);
	const frame = page.frameLocator('iframe[title="Client portal"]');
	const where = `${path} in a ${COLUMN_WIDTH}px column`;
	await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(frame.locator('[aria-busy="true"]')).toHaveCount(0);
	await expectPrivacyLink(frame, where);

	const fits = await frame.locator('html').evaluate((root) => {
		const link = root.querySelector(':scope footer a');
		return {
			scrollWidth: root.scrollWidth,
			clientWidth: root.clientWidth,
			right: link?.getBoundingClientRect().right ?? Infinity
		};
	});
	expect(fits.scrollWidth, `${where} scrolls sideways`).toBeLessThanOrEqual(fits.clientWidth);
	expect(fits.right, `${where}: the link runs past the column`).toBeLessThanOrEqual(fits.clientWidth);
}

test('the link is complete and usable in a narrow column of a Practice website', async ({ page, request }) => {
	test.setTimeout(120_000);

	for (const path of SIGNED_OUT_SCREENS) {
		await expectFitsInColumn(page, path);
	}

	const { engagementId, clientEmail } = await seedPortalClient(request, 'Riverside Doulas embedded');
	await openMagicLink(page, request, clientEmail);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));

	for (const path of portalScreens(engagementId)) {
		await expectFitsInColumn(page, path);
	}
});

