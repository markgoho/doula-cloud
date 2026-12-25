import { page as testPage } from 'vitest/browser';
import { beforeEach, expect, type Mock } from 'vitest';
import { SvelteURL } from 'svelte/reactivity';
import { pageState } from './routePage.js';

/*
 * The address as the router keeps it (#3022): `page.url` follows a hash change
 * and a `goto`, as it does under SvelteKit, so a section of the record opens
 * when its line is pressed. Call it once, at the top of a spec that mocks
 * `$app/navigation`; every test then opens on the fixture's address.
 */
export function followTheRecordAddress(goto: (href: string | URL, options?: object) => unknown) {
	const address = $state({ url: pageState.url });
	Object.defineProperty(pageState, 'url', {
		get: () => address.url,
		set: (url: URL) => {
			address.url = url;
		},
		configurable: true
	});
	const fixtureUrl = address.url;
	document.addEventListener('click', (event) => {
		const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : undefined;
		if (!link || event.defaultPrevented) return;
		event.preventDefault();
		void goto(link.getAttribute('href')!);
	});
	addEventListener('hashchange', () => {
		address.url = new SvelteURL(location.hash, address.url);
	});
	beforeEach(() => {
		address.url = fixtureUrl;
		history.replaceState(history.state, '', location.pathname + location.search);
		(goto as Mock).mockImplementation((href: string | URL) => {
			address.url = new SvelteURL(String(href), address.url);
			return Promise.resolve();
		});
	});
}

/*
 * A part of a Client's page that is not on Summary stands behind a tab, a row
 * or, for one that is neither, its address (ADR-0089): a test that asserts
 * something in one opens it first.
 */
export async function openSection(name: string) {
	await expect.element(testPage.getByRole('heading', { level: 1 })).toBeInTheDocument();
	await expect.poll(() => document.querySelector('.rp [data-home]'), { timeout: 5000 }).not.toBeNull();
	const id = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
	const link = [...document.querySelectorAll<HTMLAnchorElement>(`.rp a[href="#${CSS.escape(id)}"]`)].find((row) => row.offsetParent !== null);
	if (link) link.click();
	else pageState.url = new SvelteURL('#' + id, pageState.url);
	await expect.poll(() => document.querySelector(`#${CSS.escape(id)}`)?.hasAttribute('hidden'), { timeout: 5000 }).toBe(false);
}
