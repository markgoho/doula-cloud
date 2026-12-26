import { describe, expect, it } from 'vitest';
import { defineSearchPage, pagesIn, searchPageUrl, sectionOf, sinceLaunch } from './searchPage.js';
import { checkRelated, collectSearchPages, searchPages } from './searchPages.js';

const base = { title: 'A title', description: 'A description.', updated: '2026-12-09' };

describe('sinceLaunch (#3119)', () => {
	it('dates a data page by launch day, or by its data when that is later', () => {
		expect(sinceLaunch('2026-12-14')).toBe('2027-01-01');
		expect(sinceLaunch('2027-03-11')).toBe('2027-03-11');
	});
});

describe('sections (#3255)', () => {
	it.each([
		['/tools/a', 'tools'],
		['/compare/b', 'compare'],
		['/doula-legislation', 'bills'],
		['/doula-legislation/new-york', 'bills'],
		['/toolsy', 'guides'],
		['/how-many-doulas', 'guides']
	])('puts %s in %s', (path, section) => {
		expect(sectionOf(path)).toBe(section);
	});

	it('keeps the pages of one section', () => {
		const list = ['/tools/a', '/toolsy', '/compare/c'].map((path) => ({ ...base, path }));
		expect(pagesIn('tools', list).map((page) => page.path)).toEqual(['/tools/a']);
		expect(pagesIn('guides', list).map((page) => page.path)).toEqual(['/toolsy']);
	});
});

describe('checkRelated (#3255)', () => {
	it('passes related pages that exist, and a bills page that may not', () => {
		const list = [
			{ ...base, path: '/a', related: ['/tools/b', '/doula-legislation'] },
			{ ...base, path: '/tools/b' }
		];
		expect(checkRelated(list)).toBe(list);
	});

	it('refuses a related page that does not exist', () => {
		expect(() => checkRelated([{ ...base, path: '/a', related: ['/tools/missing'] }])).toThrow(
			'related page /tools/missing does not exist'
		);
	});
});

describe('defineSearchPage', () => {
	it.each([
		'/tools/doula-fee-calculator',
		'/tools/medicaid-doula-fees/new-york',
		'/compare/spreadsheets',
		'/doula-legislation/new-york',
		'/doula-legislation/new-york/s8622-2025',
		'/doula-reimbursement/new-york',
		'/birth-doula-contract',
		'/a1'
	])(
		'accepts %s',
		(path) => {
			expect(defineSearchPage({ ...base, path }).path).toBe(path);
		}
	);

	it.each([
		'/tools',
		'/tools/',
		'/tools/a/b/c',
		'/compare/a/b',
		'/doula-reimbursement/new-york/2025',
		'/doula-legislation/new-york/s1/extra',
		'/Tools/x',
		'/terms',
		'/resources',
		'/p',
		'/doula-contract/',
		'doula-contract',
		'/-x',
		'/other/x'
	])('refuses %s, which is outside the URL scheme', (path) => {
		expect(() => defineSearchPage({ ...base, path })).toThrow(/outside the scheme/);
	});

	it('refuses an empty title or description', () => {
		expect(() => defineSearchPage({ ...base, path: '/x', title: ' ' })).toThrow(/needs a title/);
		expect(() => defineSearchPage({ ...base, path: '/x', description: '' })).toThrow(/needs a title/);
	});

	it('refuses a date that is not a date', () => {
		expect(() => defineSearchPage({ ...base, path: '/x', updated: 'yesterday' })).toThrow(/not a date/);
		expect(() => defineSearchPage({ ...base, path: '/x', updated: '2026-13-45' })).toThrow(/not a date/);
		expect(() =>
			defineSearchPage({ ...base, path: '/x', sources: [{ url: 'https://example.com/', title: 'T', checked: '12/9/2026' }] })
		).toThrow(/checked/);
	});

	it('refuses a source that is not a URL', () => {
		expect(() =>
			defineSearchPage({ ...base, path: '/x', sources: [{ url: 'not a url', title: 'T', checked: '2026-12-09' }] })
		).toThrow(/not a URL/);
	});

	it('refuses a source with no title', () => {
		expect(() =>
			defineSearchPage({ ...base, path: '/x', sources: [{ url: 'https://example.com/', title: ' ', checked: '2026-12-09' }] })
		).toThrow(/needs a title/);
	});

	it('accepts a page with sources', () => {
		const sources = [{ url: 'https://example.com/fees', title: 'T', checked: '2026-12-01' }];
		expect(defineSearchPage({ ...base, path: '/x', sources }).sources).toEqual(sources);
	});
});

describe('collectSearchPages', () => {
	it('is every module, in path order', () => {
		const a = defineSearchPage({ ...base, path: '/tools/a' });
		const b = defineSearchPage({ ...base, path: '/compare/b' });
		expect(collectSearchPages({ one: a, two: b }).map((page) => page.path)).toEqual(['/compare/b', '/tools/a']);
	});

	it('leaves out a module with no page in this build (#3242)', () => {
		const a = defineSearchPage({ ...base, path: '/tools/a' });
		expect(collectSearchPages({ one: a, two: undefined })).toEqual([a]);
	});

	it('is empty with no module', () => {
		expect(collectSearchPages({})).toEqual([]);
	});
});

describe('searchPages', () => {
	it('is every page with a search.ts beside it, in path order, each path once', () => {
		const paths = searchPages.map((page) => page.path);
		expect(paths.length).toBeGreaterThan(0);
		expect(paths).toEqual(paths.toSorted((a, b) => a.localeCompare(b)));
		expect(new Set(paths).size).toBe(paths.length);
	});
});

describe('searchPageUrl', () => {
	it('is the origin and the path', () => {
		expect(searchPageUrl('/tools/x')).toBe('https://doula.cloud/tools/x');
	});
});
