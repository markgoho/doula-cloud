import { describe, expect, it } from 'vitest';
import { structuredDataProblems } from './builtStructuredData.js';
import { plainPageStructuredData, structuredDataTag } from './structuredData.js';

const canonical = '<link rel="canonical" href="https://doula.cloud/pricing"/>';
const good = structuredDataTag(plainPageStructuredData({ path: '/pricing', title: 'Pricing' }));
const block = (json: string) => `${canonical}<script type="application/ld+json">${json}</script>`;

describe('structuredDataProblems (#4336)', () => {
	it('passes an indexed page with its own block', () => {
		expect(structuredDataProblems('pricing.html', canonical + good)).toEqual([]);
	});

	it('refuses an indexed page with none, and a noindexed page with one', () => {
		expect(structuredDataProblems('pricing.html', canonical)).toEqual(['has 0 JSON-LD blocks, not 1']);
		expect(structuredDataProblems('x.html', `<meta name="robots" content="noindex, follow"/>${good}`)).toEqual([
			'has 1 JSON-LD blocks, not 0'
		]);
	});

	it.each(['terms.html', 'terms/2027-01-01.html', 'support.html', 'p/river-birth/request.html'])(
		'asks for none on %s',
		(file) => {
			expect(structuredDataProblems(file, canonical)).toEqual([]);
		}
	);

	it('asks for one on a page whose name only starts like those', () => {
		expect(structuredDataProblems('support-doulas.html', canonical)).toHaveLength(1);
	});

	it.each(['{', 'null', '{"@type":"WebPage"}'])('refuses a block that is not a graph: %s', (json) => {
		expect(structuredDataProblems('pricing.html', block(json))).toEqual(['its JSON-LD is not a graph']);
	});

	it('refuses a url that is not the canonical, and an id nothing defines', () => {
		const json = '{"@graph":[{"@id":"#a","url":"https://doula.cloud/other","publisher":{"@id":"#b"}}]}';
		expect(structuredDataProblems('pricing.html', block(json))).toEqual([
			"no node's url is the canonical, https://doula.cloud/pricing",
			'nothing in the block defines #b'
		]);
	});
});
