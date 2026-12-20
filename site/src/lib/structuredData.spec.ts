import { describe, expect, it } from 'vitest';
import { homeStructuredData, homeStructuredDataTag, serializeForScript } from './structuredData.js';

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
			alternateName: 'Doula Cloud', // brand:ignore: the alternateName is the two-word query on purpose
			url: 'https://doula.cloud/',
			publisher: { '@id': organization?.['@id'] }
		});
	});

	it('lists no sameAs until an account is live', () => {
		expect(JSON.stringify(homeStructuredData())).not.toContain('sameAs');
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
		const tag = homeStructuredDataTag();
		expect(tag.startsWith('<script type="application/ld+json">{')).toBe(true);
		expect(tag.endsWith('}</script>')).toBe(true);
		expect(tag.slice(1, tag.lastIndexOf('</'))).not.toContain('<');
	});
});
