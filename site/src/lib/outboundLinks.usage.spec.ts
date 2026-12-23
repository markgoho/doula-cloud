import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * Every address outside doula.cloud that a page in src/routes writes
 * carries the site's referral tags (#4116). An address built from data,
 * such as a bill's, is tagged where it is built and is not seen here.
 */
const TAGS = { utm_source: 'doula.cloud', utm_medium: 'referral' };

const UNTAGGED: readonly { start: string; reason: string }[] = [
	{ start: 'https://api.pirsch.io/pa.js', reason: 'a script the page loads, not a link' },
	{ start: 'https://npiregistry.cms.hhs.gov/api/?', reason: 'a query printed as text for a reader to run' }
];

const routes = fileURLToPath(new URL('../routes/', import.meta.url));

// The addresses a source file writes, with a `${NAME}` that the same file
// sets to a plain string filled in.
function addresses(source: string): string[] {
	const constants = new Map(
		source.matchAll(/const (\w+)\s*=\s*'([^']*)'/g).map(([, name = '', value = '']) => [name, value] as const)
	);
	return source
		.replaceAll(/\$\{(\w+)\}/g, (whole, name: string) => constants.get(name) ?? whole)
		.replaceAll('&amp;', '&')
		.match(/https?:\/\/[^\s"'`<>]+/g) ?? [];
}

function isUntagged(address: string): boolean {
	const url = new URL(address);
	if (url.hostname === 'doula.cloud' || url.hostname.endsWith('.doula.cloud')) return false;
	if (UNTAGGED.some(({ start }) => address.startsWith(start))) return false;
	return Object.entries(TAGS).some(([name, value]) => url.searchParams.get(name) !== value);
}

const written = readdirSync(routes, { recursive: true, encoding: 'utf8' })
	.filter((file) => /\.(?:svelte|ts)$/.test(file) && !/\.spec\.ts$|(?:^|\/)fixture\.ts$/.test(file))
	.flatMap((file) => addresses(readFileSync(`${routes}${file}`, 'utf8')).map((address) => ({ file, address })));

describe('an address outside doula.cloud written in a page', () => {
	it('carries the referral tags', () => {
		expect(written.filter(({ address }) => isUntagged(address))).toEqual([]);
	});

	it.each(['pricing/+page.svelte', 'pay-per-client/+page.svelte'])('is found in %s, for Stripe', (file) => {
		expect(written).toContainEqual({
			file,
			address: 'https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral'
		});
	});

	it.each(UNTAGGED)('is still written where it is excused: $start', ({ start }) => {
		expect(written.some(({ address }) => address.startsWith(start))).toBe(true);
	});

	it.each([
		['a bare link', '<a href="https://stripe.com/pricing">its fee</a>'],
		['a link broken across lines', '<a\n\thref="https://stripe.com/pricing"\n\t>its\n\tfee</a\n>'],
		['one tag of the two', '<a href="https://stripe.com/pricing?utm_source=doula.cloud">its fee</a>'],
		['a link in a script', "const source = { url: 'https://stripe.com/pricing' };"]
	])('is refused as %s', (_, source) => {
		expect(addresses(source).filter((address) => isUntagged(address))).toHaveLength(1);
	});
});
