import type { HandleClientError } from '@sveltejs/kit/hooks';
import { lostConnection } from '#lib/errorPage.js';
import { reloadOnceOnPreloadError } from '#lib/versionSkew.js';

// eslint-disable-next-line unicorn-js/no-top-level-side-effects -- SvelteKit runs this module once, as the app starts
reloadOnceOnPreloadError(globalThis);

export const handleError: HandleClientError = ({ kind, error }) => {
	const lost = lostConnection(error);
	if (!lost && kind === 'unknown') console.error(error);
	return lost;
};
