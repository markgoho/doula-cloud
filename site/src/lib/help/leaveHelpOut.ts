import type { Plugin } from 'vite';

const HELP_ROUTE = /^\s*"\/help(?:\/[^"]*)?":.*\n/gm;

/**
 * Takes Help out of the script SvelteKit writes for a page that loads one,
 * the Medicaid fees calculator: it lists every route and loads every page's
 * component from there. So a build made while Help is closed doesn't name it.
 * The pages themselves are left out by routes/help/+layout.server.ts.
 */
export const leaveHelpOut: Plugin = {
	name: 'leave-help-out',
	apply: 'build',
	transform(code, id) {
		if (/\/generated\/.*client[^/]*\/app\.js$/.test(id)) return { code: code.replaceAll(HELP_ROUTE, ''), map: undefined };
		const isHelpPage = /\/generated\/.*client[^/]*\/nodes\/\d+\.js$/.test(id) && code.includes('/routes/help/');
		return isHelpPage ? { code: 'export {};', map: undefined } : undefined;
	}
};
