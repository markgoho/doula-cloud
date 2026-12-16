import { expect, test } from '../../app/e2e/playwrightTest';
import { seedWebhookArrivals } from '../../app/e2e/stack';
import { signedInOperator, openSection } from './operator';

/*
 * The System section against the local stack at 320px and 1440px: what
 * the service is doing, with the page never wider than the screen.
 */

for (const width of [320, 1440]) {
	test(`An operator reads the System section at ${width}px`, async ({ page, request }, testInfo) => {
		await page.setViewportSize({ width, height: 900 });
		seedWebhookArrivals();
		await signedInOperator(page, request, 'operator-system-password', 'System Operator');

		await openSection(page, 'System');

		await expect(page.getByRole('heading', { name: 'System', level: 1 })).toBeVisible();
		for (const heading of ['Stripe', 'Webhooks', 'Stripe event types', 'Outboxes', 'Signup gate', 'Signup allowlist']) {
			await expect(page.getByRole('heading', { name: heading, level: 2, exact: true })).toBeVisible();
		}
		await expect(page.getByText('Platform account')).toBeVisible();

		// DataTable draws a table where the frame holds one and a group of records where it does not.
		const isNarrow = width === 320;
		const listed = (name: RegExp) => (isNarrow ? page.getByRole('group', { name }) : page.getByRole('table', { name }));
		const webhooks = listed(/last arrival and its refusals/);
		const events = listed(/each event type DoulaCloud handles/);
		const outboxes = listed(/Rows waiting, sent, skipped/);
		if (isNarrow) {
			await expect(webhooks).toContainText(/Stripe Connect[\s\S]*(EST|EDT)/);
			await expect(webhooks).toContainText(/Stripe platform[\s\S]*\(\d+ signature\)/);
			await expect(events).toContainText(/payment_intent\.succeeded[\s\S]*(EST|EDT)/);
			await expect(events).toContainText(/refund\.created[\s\S]*Not seen yet/);
			await expect(outboxes).toContainText('Portal invite');
		} else {
			await expect(webhooks.getByRole('row', { name: /^Stripe Connect .* (EST|EDT)/ }).first()).toBeVisible();
			await expect(webhooks.getByRole('row', { name: /^Stripe platform .* \(\d+ signature\)/ })).toBeVisible();
			await expect(events.getByRole('row', { name: /^payment_intent\.succeeded Stripe Connect .* (EST|EDT)$/ })).toBeVisible();
			await expect(events.getByRole('row', { name: /^refund\.created Stripe Connect Not seen yet$/ })).toBeVisible();
			await expect(outboxes.getByRole('row', { name: /^Portal invite / })).toBeVisible();
		}

		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		await page.screenshot({ path: testInfo.outputPath(`system-${width}.png`), fullPage: true });
	});
}
