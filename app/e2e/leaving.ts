import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { enterPractice, signIn } from './auth';
import { staffLandingSettled } from './mountSettled';
import { API_URL } from './ports';
import { seedClient } from './portalClient';
import { seedFoundingOwner } from './staffSignup';

export const NAME = 'Rowan Ashdown';
export const PRACTICE = 'Lantern Hill Doulas';
export const PRESSES = [['Back'], ['Back', 'Forward']];

type GoTo = (name: string) => Promise<void>;

/**
Notes which of `texts` is in the document at any time from now on, for however short a time.
*/
export async function watchFor(page: Page, texts: string[]): Promise<() => Promise<string[]>> {
	const watching = await page.evaluateHandle((wanted) => {
		const seen = new Set<string>();
		new MutationObserver(() => {
			for (const text of wanted) if (document.body.textContent.includes(text)) seen.add(text);
		}).observe(document, { childList: true, subtree: true, characterData: true });
		return { seen: () => [...seen] };
	}, texts);
	return () => watching.evaluate((each) => each.seen());
}

export async function setupStaff(page: Page, request: APIRequestContext) {
	const owner = await seedFoundingOwner(request, { practiceName: PRACTICE, staffName: NAME });
	const headers = await signIn(request, API_URL, owner.idToken);
	await seedClient(request, owner.practiceId, headers, { givenName: 'Millie', familyName: 'Thornbury' });
	await Promise.all([
		staffLandingSettled(page, owner.practiceId),
		enterPractice(page.context(), page, headers, owner.practiceId)
	]);
	const goTo = (name: string) =>
		page.getByRole('navigation', { name: 'Practice' }).getByRole('link', { name, exact: true }).first().click();
	return { ...owner, headers, goTo };
}

/**
Holds whatever the next screen has still to load, so a redirect to it stays under way until `release`.
*/
async function holdNextScreen(page: Page) {
	const asked = Promise.withResolvers<void>();
	const released = Promise.withResolvers<void>();
	await page.route('**/_app/immutable/**', async (route) => {
		asked.resolve();
		await released.promise;
		await route.continue();
	});
	return { isUnderWay: asked.promise, release: () => released.resolve() };
}

/**
Opens Staff and then Settings' request link, so Back and Forward each have a screen that reads the service.
*/
export async function openRequestLink(page: Page, goTo: GoTo) {
	await goTo('Staff');
	await expect(page.getByRole('heading', { level: 1, name: 'Staff' })).toBeVisible();
	await goTo('Settings');
	await page.getByRole('main').getByRole('link', { name: /^Request link/ }).first().click();
	await expect(page).toHaveURL(/\/settings\/request-link$/);
	await page.waitForLoadState('networkidle');
}

/**
Goes to Staff, where the service answers `status`, and makes each of `presses` while the screen that refusal leads to is still loading.
*/
export async function pressWhileLeaving(page: Page, goTo: GoTo, presses: string[], status: number) {
	const next = await holdNextScreen(page);
	await goTo('Staff');
	await next.isUnderWay;
	for (const press of presses) {
		const screen = press === 'Back' ? '/request-link' : '/staff';
		const read = page.waitForResponse(
			(response) => new URL(response.url()).pathname.endsWith(screen) && response.status() === status
		);
		await (press === 'Back' ? page.goBack() : page.goForward());
		await read;
	}
	next.release();
}
