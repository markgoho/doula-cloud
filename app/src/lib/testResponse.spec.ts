import { describe, expect, it } from 'vitest';
import { bodyText, jsonResponse, urlText } from './testResponse.js';

describe('jsonResponse', () => {
	it('carries the headers it is given, through a clone too', () => {
		const response = jsonResponse({}, 409, { 'Retry-After': '2' });
		expect(response.headers.get('Retry-After')).toBe('2');
		expect(response.clone().headers.get('retry-after')).toBe('2');
		expect(jsonResponse({}, 409).headers.has('Retry-After')).toBe(false);
	});
});

describe('bodyText', () => {
	it('returns a string body, and nothing for any other', () => {
		expect(bodyText({ body: '{"a":1}' })).toBe('{"a":1}');
		expect(bodyText({ body: new FormData() })).toBe('');
		expect(bodyText(undefined)).toBe('');
	});
});

describe('urlText', () => {
	it('reads the address from whichever form the caller passed', () => {
		expect(urlText('/api/a')).toBe('/api/a');
		expect(urlText(new URL('https://example.test/b'))).toBe('https://example.test/b');
		expect(urlText(new Request('https://example.test/c'))).toBe('https://example.test/c');
		expect(urlText(undefined)).toBe('');
	});
});
