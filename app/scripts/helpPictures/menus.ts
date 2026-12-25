// Each reader's own menu in the app, beside the one Help gives them.
import type { Browser } from '@playwright/test';
import { MENUS, READERS, SECTIONS } from '../../../site/src/lib/help/content/pages';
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
The items of a reader's Help menu that are in the app's own.
*/
export function helpMenuOf(reader: ReaderKey): string[] {
	const inApp = SECTIONS.filter((section) => !('isHelpOnly' in section));
	const keys: readonly string[] = MENUS[reader];
	return keys.flatMap((key) => inApp.filter((section) => section.key === key).map(({ name }) => name));
}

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

export interface MenuDifference {
	reader: ReaderKey;
	person: string;
	// In the app's menu and not in Help's.
	missingFromHelp: string[];
	// In Help's menu and not in the app's.
	missingFromApp: string[];
	isOrderDifferent: boolean;
}

/**
How a menu in the app differs from the one given, or undefined where they match.
*/
export function menuDifference(app: readonly string[], help: readonly string[]): Pick<MenuDifference, 'missingFromHelp' | 'missingFromApp' | 'isOrderDifferent'> | undefined {
	const missingFromHelp = app.filter((name) => !help.includes(name));
	const missingFromApp = help.filter((name) => !app.includes(name));
	const isOrderDifferent = app.filter((name) => help.includes(name)).join('\n') !== help.filter((name) => app.includes(name)).join('\n');
	return isOrderDifferent || missingFromHelp.length > 0 || missingFromApp.length > 0 ? { missingFromHelp, missingFromApp, isOrderDifferent } : undefined;
}
