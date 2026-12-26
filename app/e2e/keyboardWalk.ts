import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
import { WCAG_TAGS } from './wcag';

/*
 * The keyboard-only steps and the two-width axe scan the claims specs walk
 * with (#3461): no click, no fill, no focus, only page.keyboard, the way
 * keyboard.e2e.ts walks (#447).
 */
const MAX_TABS = 150;

export async function tabTo(page: Page, target: Locator, description: string): Promise<void> {
	await target.waitFor({ state: 'visible' });
	for (let pressed = 1; pressed <= MAX_TABS; pressed += 1) {
		await page.keyboard.press('Tab');
		if (await target.evaluate((element) => element === document.activeElement)) return;
	}
	throw new Error(`${description} is not reachable by keyboard in ${MAX_TABS} Tab presses`);
}

export async function press(page: Page, target: Locator, description: string) {
	await tabTo(page, target, description);
	await page.keyboard.press('Enter');
}

export async function typeInto(page: Page, target: Locator, text: string, description: string) {
	await tabTo(page, target, description);
	await page.keyboard.type(text);
}

/**
Answers a question by keyboard: typed to find and taken with Enter where it has a box, else reached with the arrows.
*/
export async function choose(page: Page, group: Locator, answer: string, description: string) {
	const radio = group.getByRole('radio', { name: answer, exact: true });
	const box = group.getByRole('searchbox');
	await group.waitFor({ state: 'visible' });
	if ((await box.count()) > 0) {
		await typeInto(page, box, answer, description);
		await page.keyboard.press('Enter');
	} else {
		const checked = group.getByRole('radio', { checked: true });
		await tabTo(page, (await checked.count()) > 0 ? checked : group.getByRole('radio').first(), description);
		await page.keyboard.press('Space');
		const answers = await group.getByRole('radio').count();
		for (let pressed = 1; pressed < answers && !(await radio.isChecked()); pressed += 1) {
			await page.keyboard.press('ArrowDown');
		}
	}
	await expect(radio).toBeChecked();
}

export async function pick(page: Page, target: Locator, description: string) {
	await tabTo(page, target, description);
	await page.keyboard.press('Space');
	await expect(target).toBeChecked();
}

/**
Scans the page as it stands, at the width of a desktop and at 320px.
*/
export async function scanHere(page: Page, where: string) {
	for (const width of [1280, 320]) {
		await page.setViewportSize({ width, height: 900 });
		// The phone's bottom bar overlays whatever sits under it mid-scroll, so
		// the scan reads the page at its end, where the bar is below the content.
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
		expect(
			violations.map((v) => `${v.id} (${v.impact}) on ${v.nodes.length}: ${v.nodes[0]?.target.join(' ')} -- ${v.help}`),
			`accessibility violations on ${where} at ${width}px`
		).toEqual([]);
	}
	await page.setViewportSize({ width: 1280, height: 720 });
}

export async function scan(page: Page, url: string, h1: string | RegExp) {
	await page.goto(url);
	await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
	await expect(page.locator('[role="status"][aria-busy="true"]')).toHaveCount(0);
	await expect(page.locator('[data-load-error]')).toHaveCount(0);
	await scanHere(page, url);
}

/**
The page already open: waits for it to settle, then scans.
*/
export async function scanSettled(page: Page, where: string) {
	await expect(page.locator('[role="status"][aria-busy="true"]')).toHaveCount(0);
	await expect(page.locator('[data-load-error]')).toHaveCount(0);
	await scanHere(page, where);
}
