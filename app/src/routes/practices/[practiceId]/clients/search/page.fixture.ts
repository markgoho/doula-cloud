/*
 * Finding the same Client, as the continuum check sees it (#595, #3618).
 *
 * The search opens only with `?for=<clientId>`, from a Client's record, and
 * only for an Owner or an Admin: `+page.ts`'s own load sends everyone else
 * to the Clients list, so no other session reaches this screen and none is
 * declared as a variant. No fetch fires until a search is submitted, which
 * the sweep never simulates, so there is no Practice-typed free text on
 * screen at mount.
 */
import { practiceSession, bindPage, type RouteFixture } from '../../../../routeFixture.js';
import Page from './+page.svelte';

export const fixture: RouteFixture = {
	name: 'Finding the same Client',
	params: { practiceId: 'practice-1' },
	pageData: practiceSession(['owner']),
	url: 'https://example.test/practices/practice-1/clients/search?for=client-9',
	component: bindPage(Page, { data: { ...practiceSession(['owner']), pairedId: 'client-9' } }),
	readyText: 'Find the same Client'
};
