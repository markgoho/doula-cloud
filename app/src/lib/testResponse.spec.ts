import { describe, expect, it } from 'vitest';
import { bodyText, urlText } from './testResponse.js';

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
