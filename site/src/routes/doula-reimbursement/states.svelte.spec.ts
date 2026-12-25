import type { Component } from 'svelte';
import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import Colorado from './colorado/+page.svelte';
import { counts } from './louisiana/counts.js';
import Louisiana from './louisiana/+page.svelte';
import Oregon from './oregon/+page.svelte';
import RhodeIsland from './rhode-island/+page.svelte';

const STATES: [string, string, Component][] = [
	['Colorado', '/doula-reimbursement/colorado', Colorado as Component],
	['Louisiana', '/doula-reimbursement/louisiana', Louisiana as Component],
	['Oregon', '/doula-reimbursement/oregon', Oregon as Component],
	['Rhode Island', '/doula-reimbursement/rhode-island', RhodeIsland as Component]
];

describe.each(STATES)('the %s page', (name, path, Page) => {
	it('is a search page of its own, headed with the questions a person asks', async () => {
		expect(searchPages.map((page) => page.path)).toContain(path);
		await render(PageInLayout, { page: Page });
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: `Doula reimbursement in ${name}: who pays, and since when` }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('heading', { name: `Does private insurance pay for a doula in ${name}?` }))
			.toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: `Does TRICARE pay for a doula in ${name}?` })).toBeVisible();
		await expectTheSiteFooter();
	});

	it('leads up to every state, and to an email about billing that is not on yet', async () => {
		await render(Page);
		await expect
			.element(testPage.getByRole('link', { name: 'who pays for a doula in each state' }))
			.toHaveAttribute('href', '/doula-reimbursement');
		await expect.element(testPage.getByText('one practice at a time', { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'email me' })).toHaveAttribute('href', 'mailto:hello@doula.cloud');
	});
});

describe('the Louisiana graph', () => {
	it('draws a dot and a table row for every count, and says it in words', async () => {
		await render(Louisiana);
		const graph = testPage.getByRole('img', { name: /^Line graph\. 78 doulas .* 185 in November 2026/ });
		await expect.element(graph).toBeVisible();
		expect(graph.element().querySelectorAll('.dot')).toHaveLength(counts.length);
		const table = testPage.getByRole('table', { name: 'Every count on the graph' });
		expect(table.element().querySelectorAll(':scope tbody tr')).toHaveLength(counts.length);
	});

	it('keeps every label inside the page at 320px', async () => {
		await testPage.viewport(320, 900);
		await render(Louisiana);
		const labels = [...document.querySelectorAll('.words, .tick, .years span')];
		expect(labels.length).toBeGreaterThan(5);
		expect(
			labels.filter((label) => {
				const { left, right } = label.getBoundingClientRect();
				return left < 0 || right > 320;
			})
		).toEqual([]);
	});
});
