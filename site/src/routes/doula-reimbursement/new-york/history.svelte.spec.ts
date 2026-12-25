import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../../PageInLayout.svelte';
import { expectTheSiteFooter } from '../../siteFooter.expect.js';
import Page from './+page.svelte';
import { allCounts, directoryCounts, scale } from './counts.js';
import definition from './search.js';

describe('/doula-reimbursement/new-york', () => {
	it('is registered as a search page, so the sitemap and the index list it', () => {
		expect(searchPages).toContainEqual(definition);
	});

	it('is indexable, with its own canonical', async () => {
		await render(Page);
		expect(document.title).toBe(`${definition.title} — DoulaCloud`);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://doula.cloud/doula-reimbursement/new-york'
		);
	});

	it('draws a dot for every count, and says what the graph shows to someone who cannot see it', async () => {
		await render(Page);
		const graph = testPage.getByRole('img', { name: /^Line graph\. 57 doulas .* 473 in December 2026/ });
		await expect.element(graph).toBeVisible();
		expect(graph.element().querySelectorAll('.dot')).toHaveLength(allCounts.length);
	});

	it('draws the months with no count as a dashed line of their own', async () => {
		await render(Page);
		const lines = [...document.querySelectorAll<SVGPolylineElement>('polyline')];
		const dashed = lines.filter((line) => getComputedStyle(line).strokeDasharray !== 'none');
		expect(lines).toHaveLength(3);
		expect(dashed.map((line) => line.points.length)).toEqual([2]);
	});

	it('keeps every label of the graph inside the page at 320px', async () => {
		await testPage.viewport(320, 900);
		await render(Page);
		const labels = [...document.querySelectorAll('.words, .tick, .years span')];
		const outside = labels.filter((label) => {
			const { left, right } = label.getBoundingClientRect();
			return left < 0 || right > 320;
		});
		expect(labels.length).toBeGreaterThan(10);
		expect(outside.map((label) => label.textContent)).toEqual([]);
	});

	it('has a table with every count', async () => {
		await render(Page);
		const table = testPage.getByRole('table', { name: 'Every count on the graph' });
		await expect.element(table).toBeVisible();
		expect(table.element().querySelectorAll(':scope tbody tr')).toHaveLength(allCounts.length);
		await expect.element(testPage.getByRole('row', { name: 'December 18, 2026 473 Doula directory' })).toBeVisible();
	});

	it('says the dashed line is not a count, and that Medicaid billing is not on for everyone yet', async () => {
		await render(Page);
		await expect.element(testPage.getByText("so it isn't a count", { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('one practice at a time', { exact: false })).toBeVisible();
	});

	it('carries the site footer', async () => {
		await render(PageInLayout, { page: Page });
		await expectTheSiteFooter();
	});
});

describe('the counts', () => {
	it('are in date order, each on its own day', () => {
		const dates = allCounts.map(({ date }) => date);
		expect(dates).toEqual([...new Set(dates)].toSorted((a, b) => a.localeCompare(b)));
	});

	it('are placed by date and by size', () => {
		expect(scale.across('2023-01-01')).toBe(0);
		expect(scale.across('2027-02-01')).toBe(100);
		expect(scale.down(0)).toBe(100);
		expect(scale.down(500)).toBe(0);
		expect(scale.linePoints(directoryCounts.slice(0, 1))).toBe('90.88,10.20');
	});
});
