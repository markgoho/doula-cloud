import { apiFetchWithSession } from '#lib/api.js';
import { readRoute, routeRequest } from '#lib/bffRoute.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { accountRead, type AccountSessionResult } from '#lib/accountRead.svelte.js';

/*
 * (person)/+layout.svelte and the account pages both need this endpoint --
 * the layout for the bar's name, the pages for the summary and the
 * question pages' answers -- and they mount together on every visit to
 * /account. Memoizing the one in-flight request means whichever mounts
 * first pays for it and the other reuses the same result, rather than the
 * two of them racing the same GET (#474).
 */
export function loadAccountSession(): Promise<AccountSessionResult> {
	accountRead.latest ??= (async () => {
		const response = await apiFetchWithSession(...routeRequest('GET /api/staff/session', {}));
		if (!response.ok) return { ok: false, message: await apiErrorMessage(response) };
		return { ok: true, session: await readRoute('GET /api/staff/session', response) };
	})();
	return accountRead.latest;
}

/*
 * Forgets the memoized read, so the next caller fetches again. A save on
 * one of Your account's question pages (#2044) calls it before it goes
 * back: the memo outlives an SPA navigation, so without it the summary
 * would show the name she has just changed. The layout reads the memo in
 * an effect, so the bar's name follows the same new read.
 *
 * A spec file with more than one render() calls it too, for a clean slate
 * rather than whatever the first test's fetch resolved to.
 */
export function resetAccountSession(): void {
	accountRead.latest = undefined;
}
