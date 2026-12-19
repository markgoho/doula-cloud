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
 * A section of the record that is not on its page is a pane its panel row
 * opens (ADR-0077): a test that asserts something in one opens it by its row
 * first, which also moves focus to its heading. A section on the page itself
 * has no row, so its address is followed.
 */
export async function openSection(name: string) {
	await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
	await expect.poll(() => document.querySelector('.record-panels details, .record-panels nav'), { timeout: 5000 }).not.toBeNull();
	const id = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
	const find = () => document.querySelector<HTMLAnchorElement>(`.record-panels a[href="#${CSS.escape(id)}"]`);
	if (!find()) {
		const back = document.querySelector<HTMLAnchorElement>('.split-back a');
		if (back) {
			back.click();
			await expect.poll(() => document.querySelector('.record-panels details'), { timeout: 5000 }).not.toBeNull();
		}
	}
	const row = find();
	if (row) {
		const folded = row.closest('details');
		if (folded && !folded.open && row.offsetParent === null) folded.open = true;
		row.click();
	} else pageState.url = new SvelteURL('#' + id, pageState.url);
	await expect.element(testPage.getByRole('heading', { level: 2, name, exact: true })).toHaveFocus();
}
