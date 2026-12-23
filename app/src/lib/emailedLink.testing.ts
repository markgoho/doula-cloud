/**
Keeps url's emailed link in the tab, the way the page at url does on a real
open. A page spec needs it because its own address bar never holds the token.
*/
export function keepLink(url: string | URL): void {
	const { pathname, hash } = new URL(url);
	sessionStorage.setItem(`doula-cloud:emailed-link:${pathname}`, hash.slice(1));
}

/**
Whether anything in the tab's storage still holds the token of url's link.
*/
export function isLinkKept(url: string | URL): boolean {
	const token = new URLSearchParams(new URL(url).hash.slice(1)).get('token');
	return Object.values(sessionStorage).some((value) => String(value).includes(`token=${token}`));
}
