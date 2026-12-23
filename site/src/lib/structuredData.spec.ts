import { describe, expect, it } from 'vitest';
import {
	homeStructuredData,
	indexStructuredData,
	plainPageStructuredData,
	practiceStructuredData,
	searchPageStructuredData,
	serializeForScript,
	structuredDataTag
} from './structuredData.js';

describe('the home page structured data (#3066)', () => {
	it('describes the Organization and the WebSite, linked by id', () => {
		const [organization, website] = homeStructuredData()['@graph'];
		expect(organization).toMatchObject({
			'@type': 'Organization',
			name: 'DoulaCloud',
			alternateName: 'Doula Cloud', // brand:ignore: the alternateName is the two-word query on purpose
			legalName: 'Elephantine LLC',
			url: 'https://doula.cloud/',
			logo: 'https://doula.cloud/logo.png',
			address: { addressLocality: 'Rochester', addressRegion: 'NY', addressCountry: 'US' }
		});
		expect(website).toMatchObject({
			'@type': 'WebSite',
			name: 'DoulaCloud',
			alternateName: ['Doula Cloud', 'doula.cloud'], // brand:ignore: the alternateName is the two-word query on purpose
			url: 'https://doula.cloud/',
			publisher: { '@id': organization?.['@id'] }
		});
	});

	it('says what DoulaCloud is, how to reach it, and which profiles are its own', () => {
		expect(homeStructuredData()['@graph'][0]).toMatchObject({
			description: 'DoulaCloud is software for running a doula practice.',
			email: 'hello@doula.cloud',
			contactPoint: { '@type': 'ContactPoint', email: 'hello@doula.cloud' },
			sameAs: [
				'https://www.facebook.com/profile.php?id=61597576575595',
				'https://www.instagram.com/doulacloud/',
				'https://www.youtube.com/@doulacloud',
				'https://www.tiktok.com/@doulacloud'
			]
		});
	});
});

describe('serializeForScript', () => {
	it('round-trips and never lets a script element close early', () => {
		const data = { name: '</script><script>alert(1)</script><!--' };
		const json = serializeForScript(data);
		expect(json).not.toContain('<');
		expect(JSON.parse(json)).toEqual(data);
	});

	it('wraps the home page graph in one script element', () => {
		const tag = structuredDataTag(homeStructuredData());
		expect(tag.startsWith('<script type="application/ld+json">{')).toBe(true);
		expect(tag.endsWith('}</script>')).toBe(true);
		expect(tag.slice(1, tag.lastIndexOf('</'))).not.toContain('<');
	});
});

function crumbs(data: ReturnType<typeof searchPageStructuredData>) {
	return data['@graph']
		.flatMap((node) => ('itemListElement' in node ? (node.itemListElement ?? []) : []))
		.map(({ position, name, item }) => [position, name, item]);
}

describe('a page of ours (#4336)', () => {
	const base = { title: 'A title', description: 'A description.', updated: '2026-12-09' };

	it('is an Article under its section, for a guide and a comparison', () => {
		const guide = searchPageStructuredData({ ...base, path: '/a-guide' });
		expect(guide['@graph'][0]).toMatchObject({
			'@type': 'Article',
			headline: 'A title',
			description: 'A description.',
			dateModified: '2026-12-09',
			url: 'https://doula.cloud/a-guide'
		});
		expect(crumbs(guide)).toEqual([
			[1, 'DoulaCloud', 'https://doula.cloud/'],
			[2, 'Guides', 'https://doula.cloud/guides'],
			[3, 'A title', 'https://doula.cloud/a-guide']
		]);
		expect(searchPageStructuredData({ ...base, path: '/compare/x' })['@graph'][0]).toMatchObject({ '@type': 'Article' });
	});

	it('is a WebPage for a tool or a bill, with the pages above it in the trail', () => {
		const place = { ...base, title: 'Bills in Ohio', path: '/doula-legislation/ohio' };
		const bill = searchPageStructuredData({ ...base, path: '/doula-legislation/ohio/s1' }, [place]);
		expect(bill['@graph'][0]).toMatchObject({ '@type': 'WebPage', name: 'A title' });
		expect(crumbs(bill).map(([, name]) => name)).toEqual(['DoulaCloud', 'Legislation', 'Bills in Ohio', 'A title']);
	});

	it('names a section once when the page is the section', () => {
		const hub = searchPageStructuredData({ ...base, path: '/doula-legislation' });
		expect(crumbs(hub).map(([, name]) => name)).toEqual(['DoulaCloud', 'A title']);
	});

	it('is a CollectionPage for an index and a WebPage for any other', () => {
		expect(indexStructuredData({ path: '/tools', title: 'Tools' })['@graph'][0]).toMatchObject({ '@type': 'CollectionPage' });
		expect(plainPageStructuredData({ path: '/pricing', title: 'Pricing' })['@graph'][0]).toMatchObject({ '@type': 'WebPage' });
	});

	it('describes a Practice as itself, with nothing about DoulaCloud', () => {
		const data = practiceStructuredData({
			slug: 'river-birth',
			name: 'River Birth',
			serviceDescription: 'Birth support.',
			cancellationPolicy: 'Any time.',
			supportName: 'Ada',
			supportEmail: 'ada@example.com',
			publishedAt: '2026-09-01T12:00:00.000Z'
		});
		expect(data['@graph']).toEqual([
			{
				'@type': 'Organization',
				'@id': 'https://doula.cloud/p/river-birth#practice',
				name: 'River Birth',
				description: 'Birth support.',
				url: 'https://doula.cloud/p/river-birth',
				email: 'ada@example.com'
			}
		]);
	});
});
