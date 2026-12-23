import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';

/*
 * Every address outside doula.cloud that a page in src/routes writes
 * carries the site's referral tags (#4116). An address built from data,
 * such as a bill's, is tagged where it is built and is not seen here.
 *
 * The pages under src/routes/compare are the exception (#4247): a link out
 * of one carries no utm_* value and has rel="noreferrer", because either
 * would tell a competitor that a DoulaCloud comparison page sent the reader.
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

// Whether a link out of a comparison page tells the other site where its
// reader came from.
function isAnnounced(anchor: string): boolean {
	const [address] = addresses(anchor);
	if (address === undefined || !isOutside(address)) return false;
	const linkTypes = /\srel="([^"]*)"/.exec(anchor)?.[1] ?? '';
	return hasUtm(address) || !linkTypes.split(/\s+/).includes('noreferrer');
}

function hasUtm(address: string): boolean {
	return new URL(address).searchParams.keys().some((name) => name.startsWith('utm_'));
}

function anchors(html: string): string[] {
	return html.match(/<a\s[^>]*>/g) ?? [];
}

const comparePages = Object.entries(
	import.meta.glob<Component>('../routes/compare/**/+page.svelte', { eager: true, import: 'default' })
).map(([file, Page]) => ({ file: file.replace('../routes/', ''), links: anchors(render(Page).body) }));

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

	it('is linked with no utm_* value and with noreferrer wherever it is rendered', () => {
		expect(comparePages.flatMap(({ file, links }) => links.filter((link) => isAnnounced(link)).map((link) => ({ file, link })))).toEqual([]);
	});

	it('is found in each comparison, and every one is seen as a link', () => {
		const comparisons = comparePages.filter(({ file }) => file !== 'compare/+page.svelte');
		expect(comparisons.length).toBeGreaterThan(0);
		for (const { file, links } of comparisons) {
			const own = cited
				.filter((source) => source.file === file.replace('+page.svelte', 'comparison.ts'))
				.map(({ address }) => address);
			expect(own).not.toEqual([]);
			expect(links.flatMap((link) => addresses(link))).toEqual(expect.arrayContaining(own));
		}
	});

	it.each([
		['a tag', '<a href="https://example.com/pricing?utm_campaign=x" rel="noreferrer">'],
		['no rel', '<a href="https://example.com/pricing">'],
		['noopener alone', '<a href="https://example.com/pricing" rel="noopener">']
	])('is refused with %s', (_, link) => {
		expect(isAnnounced(link)).toBe(true);
	});
});
