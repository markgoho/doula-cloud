// Each reader's own menu in the app.
import type { Browser } from '@playwright/test';
import { READERS } from '../../../site/src/lib/help/content/pages';
import type { ReaderKey } from '../../../site/src/lib/help/section';
import { ADMIN_SIGN_IN, READER_SIGN_INS, type SignIn } from '../../../site/src/lib/help/shots';
import { PREVIEW_SERVER_ORIGIN } from '../../e2e/ports';
import type { Stack } from './seed';
import { openWindow, settle } from './shoot';

export const MENU_SIGN_INS: readonly { reader: ReaderKey; signIn: SignIn }[] = [
	...READERS.map(({ key }) => ({ reader: key, signIn: READER_SIGN_INS[key] })),
	{ reader: 'run-a-team', signIn: ADMIN_SIGN_IN }
];

/**
The menu one person has in the running app, top to bottom.
*/
export async function readMenu(browser: Browser, stack: Stack, signIn: SignIn): Promise<string[]> {
	const session = await stack.sessionFor(signIn);
	const context = await openWindow(browser, { width: 1280, height: 800 }, session);
	try {
		const page = await context.newPage();
		await page.goto(`${PREVIEW_SERVER_ORIGIN}/practices/${session.practiceId}`);
		await settle(page);
		const links = page.locator(`nav a[href^="/practices/${session.practiceId}"]`).filter({ visible: true });
		const labels = await links.allInnerTexts();
		return [...new Set(labels.map((label) => label.trim().split('\n', 1)[0] ?? ''))];
	} finally {
		await context.close();
	}
}
