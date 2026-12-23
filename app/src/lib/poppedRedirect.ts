import type { AfterNavigate } from '$app/navigation';

interface Arrival {
	type: AfterNavigate['type'];
	to?: { url: URL } | null;
}

/**
The address to put right after a Back or Forward that a `load` redirected
(#4315), or nothing. SvelteKit draws the page the redirect names and leaves
the address bar on the one that was refused.
*/
export function poppedRedirectHref(navigation: Arrival, shown: string): string | undefined {
	if (navigation.type !== 'popstate' || !navigation.to) return undefined;
	const { href } = navigation.to.url;
	return href === shown ? undefined : href;
}
