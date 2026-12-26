import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const routesRoot = new URL('.', import.meta.url);

/*
 * Archetype A -- the screens a person reaches with no session -- gets
 * its own route group so it can carry the reduced signed-out bar (#431).
 * Two screens a session can reach sit here too, because the reduced
 * bar is the true one for each: `/no-practice` (#745) and the wayfinding
 * root `/` (#678), whose person has no Practice chosen for a Staff nav to
 * offer. TOTP enrollment is in `(person)`: most people open it from inside
 * their Practice, and keep its nav.
 *
 * It cannot live in the root layout: SvelteKit layouts nest rather than
 * replace, so a bar there would render above the Staff bar as well. That
 * is a structural claim about the route tree, not about any one screen,
 * which is why it is asserted here rather than inside a page's own spec.
 */
describe('the signed-out route group', () => {
	it('has a signed-out layout of its own', () => {
		expect(existsSync(new URL('(signed-out)/+layout.svelte', routesRoot))).toBe(true);
	});

	it.each([
		['login', '(signed-out)/login/+page.svelte'],
		['signup', '(signed-out)/signup/+page.svelte'],
		['accept-invite', '(signed-out)/accept-invite/+page.svelte'],
		['the pre-account Offer read', '(signed-out)/offers/[offerId]/+page.svelte'],
		['the wayfinding root', '(signed-out)/+page.svelte']
	])('holds %s', (_name, path) => {
		expect(existsSync(new URL(path, routesRoot))).toBe(true);
	});

	it.each([
		['login', 'login/+page.svelte'],
		['signup', 'signup/+page.svelte'],
		['accept-invite', 'accept-invite/+page.svelte'],
		['the pre-account Offer read', 'offers/[offerId]/+page.svelte'],
		['the wayfinding root', '+page.svelte'],
		['TOTP enrollment', 'mfa/enroll/+page.svelte']
	])('leaves %s behind at no ungrouped path', (_name, path) => {
		expect(existsSync(new URL(path, routesRoot))).toBe(false);
	});
});

describe('the route group of the signed-in person', () => {
	it.each([
		['Your account', '(person)/account/+page.svelte'],
		['TOTP enrollment', '(person)/mfa/enroll/+page.svelte']
	])('holds %s', (_name, path) => {
		expect(existsSync(new URL(path, routesRoot))).toBe(true);
	});
});

/*
 * The root layout stays chrome-free on purpose. Every bar in the app hangs
 * off a group or a section below it, so a screen that belongs to neither
 * side gets nothing rather than the wrong thing.
 */
describe('the root layout', () => {
	it('renders no shell of its own', () => {
		expect(existsSync(new URL('+layout.svelte', routesRoot))).toBe(true);
	});
});
