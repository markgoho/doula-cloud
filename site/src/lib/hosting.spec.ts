import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

interface HostingSite {
	target: string;
	headers?: { source: string; headers: { key: string; value: string }[] }[];
}

const path = fileURLToPath(new URL('../../../firebase.json', import.meta.url));
const config = JSON.parse(readFileSync(path, 'utf8')) as { hosting: HostingSite[] };

/*
 * `strict-origin-when-cross-origin`, not the app's `no-referrer` (#4012): the
 * request form and the waiting list post as plain HTML forms, and under
 * `no-referrer` a browser sends those with `Origin: null`, which the BFF's
 * cross-site check refuses.
 */
it('every page of the site keeps its path and query from another origin', () => {
	expect(config.hosting.map(({ target }) => target)).toEqual(['site']);
	expect(config.hosting[0]?.headers).toContainEqual(
		{ source: '**', headers: [{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] }
	);
});

it('keeps the file the Q&A reads out of search results', () => {
	expect(config.hosting[0]?.headers).toContainEqual(
		{ source: '/ask-source.json', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }
	);
});
