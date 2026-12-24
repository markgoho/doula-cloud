import type { BrowserContext, Page } from '@playwright/test';

/**
Loads `tab`'s next pages as a browser with no `BroadcastChannel` does, where no
other tab can tell it that the session they share has ended (#4498): it finds
out from the service.
*/
export async function leaveUntold(tab: Page): Promise<void> {
	await tab.addInitScript(() => Reflect.deleteProperty(globalThis, 'BroadcastChannel'));
}

export async function openUntoldTab(context: BrowserContext): Promise<Page> {
	const tab = await context.newPage();
	await leaveUntold(tab);
	return tab;
}
