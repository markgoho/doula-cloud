import { describe, expect, it } from 'vitest';
import {
	collectRequestLinks,
	outcomeOf,
	requestEndpoint,
	requestPagePath,
	requestPageTitle,
	type RequestLink
} from './requestLink.js';

describe('the addresses of a request link (#3178)', () => {
	it('posts to the public endpoint the Hosting rewrite carries to the BFF', () => {
		expect(requestEndpoint('rochester-doulas')).toBe('/api/public/practices/rochester-doulas/consultation-requests');
	});

	it('lives at /p/<slug>/request with no trailing slash', () => {
		expect(requestPagePath('rochester-doulas')).toBe('/p/rochester-doulas/request');
	});

	it('encodes a slug that is not a plain path segment', () => {
		expect(requestPagePath('a b/c')).toBe('/p/a%20b%2Fc/request');
		expect(requestEndpoint('a b/c')).toContain('/a%20b%2Fc/');
	});
});

const link = (slug: string): RequestLink => ({ slug, name: slug, hostedPage: false });

describe('collectRequestLinks', () => {
	it('returns the links in slug order whatever order the glob listed them in', () => {
		expect(
			collectRequestLinks({ '/request-links/b.json': link('b'), '/request-links/a.json': link('a') }).map(
				({ slug }) => slug
			)
		).toEqual(['a', 'b']);
	});
});

describe('requestPageTitle', () => {
	it('names the Practice', () => {
		expect(requestPageTitle('Rochester Doulas')).toBe('Request a consultation with Rochester Doulas');
	});

	it('cuts a very long name, so a tab and a search result show a name and not a paragraph', () => {
		const title = requestPageTitle(`${'Long '.repeat(40)}Doulas`);
		expect(title.length).toBeLessThan(100);
		expect(title.endsWith('…')).toBe(true);
	});

	it('collapses the whitespace in a name', () => {
		expect(requestPageTitle('  Rochester \n Doulas ')).toBe('Request a consultation with Rochester Doulas');
	});
});

describe('outcomeOf: what the page does with the BFF answer to a JSON post', () => {
	it('moves on when the request was received', () => {
		expect(outcomeOf(200, { received: true })).toEqual({ kind: 'sent' });
	});

	it('shows the message the BFF wrote for each field it refused', () => {
		expect(
			outcomeOf(422, {
				code: 'INVALID_ARGUMENT',
				message: 'There is a problem with your request',
				details: { email: 'Enter an email address in the right format, like name@example.com', name: 'Enter your name' }
			})
		).toEqual({
			kind: 'errors',
			errors: {
				name: 'Enter your name',
				email: 'Enter an email address in the right format, like name@example.com'
			}
		});
	});

	it('ignores a detail for a field the page has no control for, and a message that is not text', () => {
		expect(outcomeOf(422, { details: { website: 'no', phone: 7, message: '' } })).toEqual({
			kind: 'redirect',
			path: '/request/not-sent'
		});
	});

	it.each([
		['no body', undefined],
		['a body that is not an object', 'text'],
		['a body with no details', {}],
		['details that are not an object', { details: 'x' }],
		// A JSON `null` is what the BFF's body decodes to when it sends one.
		// eslint-disable-next-line unicorn/no-null -- the value under test
		['null details', { details: null }],
		// eslint-disable-next-line unicorn/no-null -- the value under test
		['a null body', null]
	])('sends a 422 with %s to the page that says it was not sent', (_label, body) => {
		expect(outcomeOf(422, body)).toEqual({ kind: 'redirect', path: '/request/not-sent' });
	});

	it('sends an unknown or turned-off link to the closed page, as the 303 does', () => {
		expect(outcomeOf(404, {})).toEqual({ kind: 'redirect', path: '/request/closed' });
	});

	it.each([400, 413, 415])('sends a %i to the page that says it was not sent', (status) => {
		expect(outcomeOf(status, {})).toEqual({ kind: 'redirect', path: '/request/not-sent' });
	});

	it.each([429, 500, 502, 403])('sends a %i to the page that says to try later', (status) => {
		expect(outcomeOf(status, {})).toEqual({ kind: 'redirect', path: '/request/try-later' });
	});
});
