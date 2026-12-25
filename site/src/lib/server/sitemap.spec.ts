import { describe, expect, it } from 'vitest';
import { MENUS } from '#lib/help/content/pages.js';
import type { PracticePage } from '#lib/practicePage.js';
import { practicePages } from './practicePages.js';
import { requestLinks } from './requestLinks.js';
import { renderSitemap } from './sitemap.js';

const page: PracticePage = {
	slug: 'river-birth',
	name: 'River Birth',
	serviceDescription: 'Birth support.',
	cancellationPolicy: 'Full refund.',
	supportName: 'Ada Owner',
	supportEmail: 'ada@example.com',
	publishedAt: '2026-09-01T12:00:00Z'
};

describe('renderSitemap', () => {
	it('lists the home page and each Practice page with its publish date', () => {
		const xml = renderSitemap([page]);
		expect(xml).toContain('<url><loc>https://doula.cloud/</loc></url>');
		expect(xml).toContain(
			'<url><loc>https://doula.cloud/p/river-birth</loc><lastmod>2026-09-01T12:00:00.000Z</lastmod></url>'
		);
	});

	it('lists the Terms of Service and the Privacy Policy (#1556)', () => {
		const xml = renderSitemap([]);
		expect(xml).toContain('<url><loc>https://doula.cloud/terms</loc></url>');
		expect(xml).toContain('<url><loc>https://doula.cloud/privacy</loc></url>');
	});

	it('lists each search page with its updated date, and their index (#3082)', () => {
		const xml = renderSitemap(
			[],
			[
				{ path: '/tools/a', title: 'A', description: 'a', updated: '2026-12-01' },
				{ path: '/compare/b', title: 'B', description: 'b', updated: '2026-12-09' }
			]
		);
		expect(xml).toContain('<url><loc>https://doula.cloud/tools/a</loc><lastmod>2026-12-01</lastmod></url>');
		expect(xml).toContain('<url><loc>https://doula.cloud/compare/b</loc><lastmod>2026-12-09</lastmod></url>');
		expect(xml).toContain('<url><loc>https://doula.cloud/resources</loc><lastmod>2026-12-09</lastmod></url>');
	});

	it('lists /tools and /compare with their newest page, and only while each has one (#3070)', () => {
		const xml = renderSitemap(
			[],
			[
				{ path: '/tools/a', title: 'A', description: 'a', updated: '2026-12-01' },
				{ path: '/tools/c', title: 'C', description: 'c', updated: '2026-12-05' },
				{ path: '/pay-per-birth', title: 'B', description: 'b', updated: '2026-12-09' }
			]
		);
		expect(xml).toContain('<url><loc>https://doula.cloud/tools</loc><lastmod>2026-12-05</lastmod></url>');
		expect(xml).not.toContain('https://doula.cloud/compare<');
	});

	it('leaves the search page index out while there is no search page (#3082)', () => {
		expect(renderSitemap([], [])).not.toContain('/resources');
	});

	it('lists /pricing, which is indexed (ADR-0044, #284)', () => {
		expect(renderSitemap([])).toContain('<url><loc>https://doula.cloud/pricing</loc></url>');
	});

	it('lists /support, which Stripe reads (#358)', () => {
		expect(renderSitemap([])).toContain('<url><loc>https://doula.cloud/support</loc></url>');
	});

	it('never lists the removed pilot terms, or a /p/ index (#444, #3136)', () => {
		const xml = renderSitemap([page]);
		expect(xml).not.toContain('pilot-terms');
		expect(xml).not.toContain('https://doula.cloud/p/</loc>');
	});

	it('never lists the noindexed waitlist landing pages (#1799)', () => {
		const xml = renderSitemap([page]);
		expect(xml).not.toContain('check-your-inbox');
		expect(xml).not.toContain('on-the-list');
	});

	it('lists each request page, and never its /sent page or an outcome page (#3178)', () => {
		const xml = renderSitemap([], [], [
			{ slug: 'river-birth', name: 'River Birth', hostedPage: false },
			{ slug: 'oak', name: 'Oak', hostedPage: true }
		]);
		expect(xml).toContain('<url><loc>https://doula.cloud/p/river-birth/request</loc></url>');
		expect(xml).toContain('<url><loc>https://doula.cloud/p/oak/request</loc></url>');
		expect(xml).not.toContain('/request/sent');
		expect(xml).not.toContain('/request/closed');
		expect(xml).not.toContain('/request/not-sent');
		expect(xml).not.toContain('/request/try-later');
		expect(xml).not.toContain('https://doula.cloud/p/river-birth<');
	});

	it('lists Help once: its question, the two shared pages, and the version for someone who runs a team (#4675)', () => {
		const listed = renderSitemap([])
			.matchAll(/<loc>https:\/\/doula\.cloud(\/help[^<]*)<\/loc>/g)
			.map(([, path]) => path)
			.toArray();
		expect(listed).toEqual([
			'/help',
			'/help/run-a-team',
			'/help/your-account',
			'/help/signing-in',
			...MENUS['run-a-team'].map((section) => `/help/run-a-team/${section}`)
		]);
	});

	it('is still a valid sitemap with no Practice pages at all', () => {
		expect(renderSitemap([])).toMatch(
			/<urlset[^>]*>\n<url><loc>https:\/\/doula.cloud\/<\/loc><\/url>\n(?:<url>.*<\/url>\n)*<\/urlset>/
		);
	});
});

describe('requestLinks', () => {
	it('is whatever the sync script wrote, in slug order', () => {
		const slugs = requestLinks.map(({ slug }) => slug);
		expect(slugs).toEqual(slugs.toSorted((a, b) => a.localeCompare(b)));
	});
});

describe('practicePages', () => {
	it('is whatever the sync script wrote, in slug order', () => {
		const slugs = practicePages.map(({ slug }) => slug);
		expect(slugs).toEqual(slugs.toSorted((a, b) => a.localeCompare(b)));
	});
});
