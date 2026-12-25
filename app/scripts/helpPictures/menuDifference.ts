// How a reader's menu in the app and the one Help gives them compare.
import { MENUS, SECTIONS } from '../../../site/src/lib/help/content/pages';
import type { ReaderKey } from '../../../site/src/lib/help/section';

/**
The items of a reader's Help menu that are in the app's own.
*/
export function helpMenuOf(reader: ReaderKey): string[] {
	const inApp = SECTIONS.filter((section) => !('isHelpOnly' in section));
	const keys: readonly string[] = MENUS[reader];
	return keys.flatMap((key) => inApp.filter((section) => section.key === key).map(({ name }) => name));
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
