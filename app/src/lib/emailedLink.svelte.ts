import { goto } from '$app/navigation';
import { page } from '#lib/appState.svelte.js';

/**
What an emailed link carries in its fragment: `#token=...&email=...`. A
browser sends no fragment to a server, so neither is in a request log
(#4012). `address` is a label only: the token alone names the account.
*/
export interface EmailedLink {
	readonly token: string;
	readonly address: string;
	/**
	Drops the copy a reload would read, once the link is spent.
	*/
	forget(): void;
}

const storageKey = (pathname: string) => `doula-cloud:emailed-link:${pathname}`;

function readKept(key: string): string {
	try {
		return sessionStorage.getItem(key) ?? '';
	} catch {
		return '';
	}
}

function keep(key: string, fragment: string): void {
	try {
		sessionStorage.setItem(key, fragment);
	} catch {
		// The open page still holds the token; only a reload loses it.
	}
}

function forget(key: string): void {
	try {
		sessionStorage.removeItem(key);
	} catch {
		// Nothing was kept.
	}
}

/* istanbul ignore start -- a real reload would restart the page the spec runs in; the spec passes its own */
const reloadPage = () => location.reload();
/* istanbul ignore stop */

const valueIn = (fragment: string, name: string) => new URLSearchParams(fragment).get(name) ?? '';
const tokenIn = (fragment: string) => valueIn(fragment, 'token');

/**
Reads the emailed link this page was opened from, then takes the token off
the address bar. The tab keeps a copy for this page, so a reload still works.
Call it once, as the component initializes.

A token in the query is not read: that link is out of date, and the page
offers a new one.
*/
export function openEmailedLink(reload: () => void = reloadPage): EmailedLink {
	const key = storageKey(page.url.pathname);
	const fromAddress = page.url.hash.slice(1);
	const fragment = tokenIn(fromAddress) ? fromAddress : readKept(key);

	$effect(() => {
		// `location`, not `page.url`: the drag surface mounts this page under
		// an address of its own, which must not be navigated away from.
		if (tokenIn(location.hash.slice(1))) {
			keep(key, location.hash.slice(1));
			void goto(location.pathname + location.search, { replace: true, reset: false });
		}

		// A second link opened in this tab changes only the fragment, which
		// loads nothing.
		const onHashChange = () => {
			if (tokenIn(location.hash.slice(1))) reload();
		};
		addEventListener('hashchange', onHashChange);
		return () => removeEventListener('hashchange', onHashChange);
	});

	return {
		token: tokenIn(fragment),
		address: valueIn(fragment, 'email'),
		forget: () => forget(key)
	};
}
