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
		const link = (event.target as Element).closest?.('a[href^="#"]');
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
 * The record shows one section at a time: a test that asserts something in a
 * section other than the phase's first opens it by its line first, which also
 * moves focus to its heading.
 */
export async function openSection(name: string, clientName: string) {
	const nav = testPage.getByRole('navigation', { name: clientName });
	const escaped = name.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
	await nav.getByRole('link', { name: new RegExp(`^${escaped}(,|$)`) }).click();
	await expect.element(testPage.getByRole('heading', { level: 2, name, exact: true })).toHaveFocus();
}
