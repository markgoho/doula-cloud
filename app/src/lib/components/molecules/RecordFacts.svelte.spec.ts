import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { describe, expect, it } from 'vitest';
import RecordFacts, { type RecordFact } from './RecordFacts.svelte';

const rich = createRawSnippet(() => ({ render: () => '<span>37 weeks over a line</span>' }));

function setup(facts: RecordFact[]) {
	return render(RecordFacts, { facts });
}

describe('RecordFacts', () => {
	it('draws each fact with its label and its value', async () => {
		await setup([
			{ label: 'Care phase', value: 'Active' },
			{ label: 'Doulas', value: 'Priya Raman, Bo Ng', isGrowing: true }
		]);

		await expect.element(page.getByText('Care phase')).toBeVisible();
		await expect.element(page.getByText('Active')).toBeVisible();
		await expect.element(page.getByText('Priya Raman, Bo Ng')).toBeVisible();
	});

	it('draws a day as a time, with its lighter words after it', async () => {
		await setup([{ label: 'Born', value: 'Aug 14, 2026', datetime: '2026-08-14', more: '3 weeks postpartum' }]);

		await expect.element(page.getByText('3 weeks postpartum')).toBeVisible();
		await expect.element(page.getByText('Aug 14, 2026')).toHaveAttribute('datetime', '2026-08-14');
	});

	it('draws lighter words after a plain value', async () => {
		await setup([{ label: 'Due', value: 'Mar 1, 2027', more: '37 weeks' }]);

		await expect.element(page.getByText('Mar 1, 2027')).toBeVisible();
		await expect.element(page.getByText('37 weeks')).toBeVisible();
	});

	it('draws the acts that change a fact after it', async () => {
		const acts = createRawSnippet(() => ({ render: () => '<button type="button">Mark care complete</button>' }));
		await setup([{ label: 'Care phase', value: 'Active', acts }]);

		await expect.element(page.getByText('Active')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Mark care complete' })).toBeVisible();
	});

	it('draws a list of names comma-joined, each kept whole, with its acts under them', async () => {
		const acts = createRawSnippet(() => ({ render: () => '<button type="button">Change</button>' }));
		const { container } = await setup([{ label: 'Doulas', names: ['Bethany Kroll', 'Priya Raman'], isGrowing: true, acts }]);

		await expect.element(page.getByText('Bethany Kroll')).toBeVisible();
		await expect.element(page.getByText('Priya Raman')).toBeVisible();
		expect(container.querySelector('dd')?.textContent).toContain('Bethany Kroll, Priya Raman');
		expect(container.querySelectorAll('.name')).toHaveLength(2);
		const names = container.querySelector(':scope dd > span')!.getBoundingClientRect();
		const act = container.querySelector('button')!.getBoundingClientRect();
		expect(act.top).toBeGreaterThanOrEqual(names.bottom);
	});

	it('draws a richer cell in place of a value', async () => {
		await setup([{ label: 'Pregnancy', rich, isWide: true }]);

		await expect.element(page.getByText('37 weeks over a line')).toBeVisible();
	});
});
