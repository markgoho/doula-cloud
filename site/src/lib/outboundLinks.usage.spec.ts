import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * Every address outside doula.cloud that a page in src/routes writes
 * carries the site's referral tags (#4116). An address built from data,
 * such as a bill's, is tagged where it is built and is not seen here.
 *
 * The pages under src/routes/compare are the exception (#4247): a link out
 * of one carries no utm_* value and has rel="noreferrer", because either
 * would tell a competitor that a DoulaCloud comparison page sent the reader.
 * compare.svelte.spec.ts holds the rendered pages to the same rule.
 */
const COMPARE = 'compare/';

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

function isOutside(address: string): boolean {
	const { hostname } = new URL(address);
	return hostname !== 'doula.cloud' && !hostname.endsWith('.doula.cloud');
}

function isUntagged(address: string): boolean {
	const url = new URL(address);
	if (!isOutside(address)) return false;
	if (UNTAGGED.some(({ start }) => address.startsWith(start))) return false;
	return Object.entries(TAGS).some(([name, value]) => url.searchParams.get(name) !== value);
}

function hasUtm(address: string): boolean {
	return new URL(address).searchParams.keys().some((name) => name.startsWith('utm_'));
}

// Whether every link in a component with this href has this rel, and it has one.
function hasLinkType(source: string, href: string, expected: string): boolean {
	const links = (source.match(/<a\s[^>]*>/g) ?? []).filter((link) => link.includes(`href=${href}`));
	return links.length > 0 && links.every((link) => link.includes(`rel=${expected}`));
}

const written = readdirSync(routes, { recursive: true, encoding: 'utf8' })
	.filter((file) => /\.(?:svelte|ts)$/.test(file) && !/\.spec\.ts$|(?:^|\/)fixture\.ts$/.test(file))
	.flatMap((file) => addresses(readFileSync(`${routes}${file}`, 'utf8')).map((address) => ({ file, address })));

describe('an address outside doula.cloud written in a page', () => {
	it('carries the referral tags', () => {
		expect(written.filter(({ file, address }) => !file.startsWith(COMPARE) && isUntagged(address))).toEqual([]);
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

describe('an address outside doula.cloud on a comparison page (#4247)', () => {
	const cited = written.filter(({ file, address }) => file.startsWith(COMPARE) && isOutside(address));

	it('carries no utm_* value where it is written', () => {
		expect(cited.filter(({ address }) => hasUtm(address))).toEqual([]);
	});

	it.each(['honeybook', 'dubsado', 'doulado'])('is found in %s', (tool) => {
		expect(cited.some(({ file }) => file === `compare/${tool}/comparison.ts`)).toBe(true);
	});

	it.each([
		['compare/Comparison.svelte', '{from.url}', '"noreferrer"'],
		['../lib/components/SearchPageFrame.svelte', '{source.href}', '{sourceLinkType}']
	])('is linked with noreferrer in %s', (file, href, linkType) => {
		expect(hasLinkType(readFileSync(`${routes}${file}`, 'utf8'), href, linkType)).toBe(true);
	});

	it.each([
		['no rel', '<a href={from.url}>'],
		['noopener alone', '<a href={from.url} rel="noopener">'],
		['noreferrer on one link of two', '<a href={from.url} rel="noreferrer">a</a> <a href={from.url}>']
	])('is refused with %s', (_, source) => {
		expect(hasLinkType(source, '{from.url}', '"noreferrer"')).toBe(false);
	});
});
