import { describe, expect, it } from 'vitest';
import { poppedRedirectHref } from './poppedRedirect.js';

const refused = 'https://app.test/practices/p';
const login = 'https://app.test/login?returnTo=%2Fpractices%2Fp';
const to = (href: string) => ({ url: new URL(href) });

describe('poppedRedirectHref', () => {
	it('names the page a redirect drew when Back left the address on the refused one', () => {
		expect(poppedRedirectHref({ type: 'popstate', to: to(login) }, refused)).toBe(login);
	});

	it('leaves Back alone when the address is already the page it drew', () => {
		expect(poppedRedirectHref({ type: 'popstate', to: to(refused) }, refused)).toBeUndefined();
	});

	it('leaves every other navigation alone', () => {
		expect(poppedRedirectHref({ type: 'goto', to: to(login) }, refused)).toBeUndefined();
		expect(poppedRedirectHref({ type: 'popstate' }, refused)).toBeUndefined();
	});
});
