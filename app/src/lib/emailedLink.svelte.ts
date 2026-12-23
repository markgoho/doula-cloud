import { goto } from '$app/navigation';
import { page } from '#lib/appState.svelte.js';
import { isUnusableLink, LINK_EXPIRED_OR_USED, LINK_NOT_COMPLETE } from '#lib/formErrors.js';

/**
What an emailed link carries in its fragment: `#token=...&email=...`. A
browser sends no fragment to a server, so neither is in a request log
(#4012). `address` is a label only: the token alone names the account.
*/
export interface EmailedLink {
	readonly token: string;
	readonly address: string;
	/**
	What to say when there is no token: the link was cut short, or this tab
	already spent it.
	*/
	readonly noTokenMessage: string;
	/**
	Whether the BFF refused the link itself, so no retry can work. If so, the
	link is forgotten. A refusal that can be retried keeps it.
	*/
	isRefused(response: Response): Promise<boolean>;
	/**
	Drops the token from the tab's storage, once it is spent: this page's copy
	and the copy each other page kept of the same token. `isCopyAt` narrows
	those others by path, for a token that is still good somewhere else.
	*/
	forget(isCopyAt?: (pathname: string) => boolean): void;
}

const KEY_PREFIX = 'doula-cloud:emailed-link:';
const storageKey = (pathname: string) => `${KEY_PREFIX}${pathname}`;
// Kept in place of a spent token, so a reload does not call the link cut short.
const SPENT = 'spent';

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

/* istanbul ignore start -- a real reload would restart the page the spec runs in; the spec passes its own */
const reloadPage = () => location.reload();
/* istanbul ignore stop */

const valueIn = (fragment: string, name: string) => new URLSearchParams(fragment).get(name) ?? '';
const tokenIn = (fragment: string) => valueIn(fragment, 'token');

function forgetCopies(ownKey: string, token: string, isCopyAt: (pathname: string) => boolean): void {
	try {
		sessionStorage.setItem(ownKey, SPENT);
		for (const key of Object.keys(sessionStorage)) {
			if (!key.startsWith(KEY_PREFIX) || !isCopyAt(key.slice(KEY_PREFIX.length))) continue;
			if (tokenIn(readKept(key)) === token) sessionStorage.setItem(key, SPENT);
		}
	} catch {
		// Nothing was kept.
	}
}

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

	const token = tokenIn(fragment);
	const forget: EmailedLink['forget'] = (isCopyAt = () => true) => forgetCopies(key, token, isCopyAt);

	return {
		token,
		address: valueIn(fragment, 'email'),
		noTokenMessage: fragment === SPENT ? LINK_EXPIRED_OR_USED : LINK_NOT_COMPLETE,
		forget,
		async isRefused(response) {
			const isUnusable = await isUnusableLink(response);
			if (isUnusable) forget();
			return isUnusable;
		}
	};
}
