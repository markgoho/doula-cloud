import { SIGNUP_URL } from './product.js';

// Copies an arriving visitor's campaign tags onto the site's own links and
// the signup link (ADR-0082). Its source text is the inline script every page
// ships, so it reaches for nothing outside its own body. It watches the page
// because a hydrating calculator page writes its links back without the tags.
/* istanbul ignore next -- the shipped inline script must carry no coverage counters; the specs call it directly */
export function carryUtmTags(search: string, signupUrl: string): MutationObserver | undefined {
	const arrived = new URLSearchParams(search);
	const tags = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].flatMap((name) => {
		const value = arrived.get(name);
		return value ? [{ name, value }] : [];
	});
	if (tags.length === 0) return;
	const signup = new URL(signupUrl);
	const carry = () => {
		for (const link of document.querySelectorAll('a[href]')) {
			const href = link.getAttribute('href') ?? '';
			if (href.startsWith('#')) continue;
			const url = new URL(href, location.href);
			const isSignup = url.origin === signup.origin && url.pathname === signup.pathname;
			if (!isSignup && url.origin !== location.origin) continue;
			for (const { name, value } of tags) {
				if (!url.searchParams.has(name)) url.searchParams.set(name, value);
			}
			if (url.href !== href) link.setAttribute('href', url.href);
		}
	};
	carry();
	const observer = new MutationObserver(carry);
	observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ['href'] });
	return observer;
}

export const utmLinksScript = `(${carryUtmTags.toString()})(location.search, ${JSON.stringify(SIGNUP_URL)});`;

// Built here and not in the layout, where a closing script tag would end the
// component's own script block.
export const utmLinksScriptElement = `<script>${utmLinksScript}</script>`;
