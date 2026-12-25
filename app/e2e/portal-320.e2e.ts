import { bffPath } from './bffUrl';
import { expect, test, type Page } from '@playwright/test';
import { seedInvoice } from './stack';
import { seedPortalClient, signInPortalClient } from './portalClient';

// #1568: at 320px every signed-in portal screen scrolled the whole
// document sideways, because the top bar's nav row laid five items on one
// line. The continuum sweep could not see it: it measures a route inside a
// frame, and the shell is not in the frame. This walks the real
// authenticated layout instead, signed in as a Client, so the shell and
// each route are measured together, the way she meets them.
//
// ADR-0024 makes 320px complete and usable a conformance commitment, so
// the width is the commitment itself, not a device.
test.use({ viewport: { width: 320, height: 640 } });

// Three places and More are the bar at the foot of the screen; the rest are
// behind More, which opens a drawer (ADR-0077). seedEngagement's default
// kind is a birth Engagement, which offers a Birth plan.
const BAR_LABELS = ['Your care', 'Messages', 'Invoices', 'More'];
const MORE_LABELS = ['Birth plan', 'Contract', 'Account'];

async function expectNoSidewaysScroll(page: Page): Promise<void> {
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	expect(scrollWidth, `${page.url()} scrolls sideways at 320px`).toBeLessThanOrEqual(clientWidth);
}

test('no signed-in portal screen scrolls sideways at 320px', async ({ page, request }) => {
	const { practiceId, engagementId, clientEmail } = await seedPortalClient(request, 'Riverside Doulas');
	const invoiceId = seedInvoice(practiceId, engagementId, {
		reference: 'A4B2-0011',
		paymentIntentId: 'in_e2e_open_320'
	});

	await signInPortalClient(page, request, clientEmail);
	const hub = `/portal/engagements/${engagementId}`;
	await expect(page).toHaveURL(new RegExp(`${hub}$`));

	const nav = page.getByRole('navigation', { name: 'Your care' });
	for (const label of BAR_LABELS.slice(0, 3)) {
		await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
	}
	const more = nav.getByRole('button', { name: 'More', exact: true });
	await expect(more).toBeVisible();

	// Reachable by keyboard, not only visible: Tab from the top of the page
	// meets every place in the bar in turn.
	const reached = new Set<string>();
	for (let press = 0; press < 80 && reached.size < BAR_LABELS.length; press++) {
		await page.keyboard.press('Tab');
		const name = await page.evaluate(() => {
			const focused = document.activeElement;
			return focused?.closest('nav') ? focused.textContent.trim() : '';
		});
		if (BAR_LABELS.includes(name)) reached.add(name);
	}
	expect(reached).toEqual(new Set(BAR_LABELS));

	await more.click();
	const drawer = page.getByRole('dialog', { name: 'More' });
	for (const label of MORE_LABELS) {
		await expect(drawer.getByRole('link', { name: label, exact: true })).toBeVisible();
	}
	await expect(drawer.getByRole('button', { name: 'Sign out' })).toBeVisible();
	await expectNoSidewaysScroll(page);
	await page.keyboard.press('Escape');

	// Each route beside the read its own mount ends on, named rather than
	// waited out with `networkidle` (mountSettled.ts says why): the loaded
	// screen is the one that has to fit, not the shell before its content.
	const routes: Array<{ path: string; read: string }> = [
		{ path: hub, read: bffPath('GET /api/portal/engagements/{engagementId}/visits', { engagementId }) },
		{ path: `${hub}/messages`, read: bffPath('GET /api/portal/engagements/{engagementId}/messages', { engagementId }) },
		{ path: `${hub}/birth-plan`, read: bffPath('GET /api/portal/engagements/{engagementId}/birth-plan', { engagementId }) },
		{ path: `${hub}/contract`, read: bffPath('GET /api/portal/engagements/{engagementId}/contract', { engagementId }) },
		{ path: `${hub}/notifications`, read: bffPath('GET /api/portal/engagements/{engagementId}/notification-preference', { engagementId }) },
		{ path: `${hub}/invoices`, read: bffPath('GET /api/portal/engagements/{engagementId}/invoices', { engagementId }) },
		{ path: `${hub}/invoices/${invoiceId}`, read: bffPath('GET /api/portal/engagements/{engagementId}/invoices/{invoiceId}', { engagementId, invoiceId }) },
		{ path: `${hub}/account`, read: bffPath('GET /api/portal/engagements/{engagementId}/support-person', { engagementId }) },
		{ path: `${hub}/share-care`, read: bffPath('GET /api/portal/engagements/{engagementId}/support-person', { engagementId }) },
		{ path: `${hub}/sign-in-address`, read: bffPath('GET /api/portal/session', {}) }
	];
	for (const { path, read } of routes) {
		const settled = page.waitForResponse((response) => new URL(response.url()).pathname === read);
		await page.goto(path);
		await settled;
		await expect(page.getByText('Loading...')).toHaveCount(0);
		await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
		await expectNoSidewaysScroll(page);
	}
});
