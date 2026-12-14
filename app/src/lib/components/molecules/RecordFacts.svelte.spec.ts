import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { describe, expect, it } from 'vitest';
import '#lib/styles/app.css';
import RecordFacts, { type RecordFact } from './RecordFacts.svelte';

const rich = createRawSnippet(() => ({ render: () => '<span>37 weeks over a line</span>' }));

function setup(facts: RecordFact[]) {
	return render(RecordFacts, { facts });
}

describe('RecordFacts', () => {
	it('draws each fact with its label and its value', async () => {
		await setup([
			{ label: 'Care', value: 'Active' },
			{ label: 'Doulas', value: 'Priya Raman, Bo Ng', isGrowing: true }
		]);

		await expect.element(page.getByText('Care', { exact: true })).toBeVisible();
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
		const acts = createRawSnippet(() => ({ render: () => '<button type="button">End care</button>' }));
		await setup([{ label: 'Care', value: 'Active', acts }]);

		await expect.element(page.getByText('Active')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'End care' })).toBeVisible();
	});

	it('draws a list of names comma-joined, each kept whole, with its acts beside them when they fit', async () => {
		await page.viewport(1920, 900);
		const acts = createRawSnippet(() => ({ render: () => '<button type="button">Change</button>' }));
		const { container } = await setup([{ label: 'Doulas', names: ['Bethany Kroll', 'Priya Raman'], isGrowing: true, acts }]);

		await expect.element(page.getByText('Bethany Kroll')).toBeVisible();
		await expect.element(page.getByText('Priya Raman')).toBeVisible();
		expect(container.querySelector('dd')?.textContent).toContain('Bethany Kroll, Priya Raman');
		expect(container.querySelectorAll('.name')).toHaveLength(2);
		const names = container.querySelector(':scope dd > span')!.getBoundingClientRect();
		const act = container.querySelector('button')!.getBoundingClientRect();
		expect(act.top).toBeLessThan(names.bottom);
		expect(act.left).toBeGreaterThanOrEqual(names.right);
	});

	it('drops the acts under a list of names when they do not fit beside it', async () => {
		await page.viewport(320, 700);
		const acts = createRawSnippet(() => ({ render: () => '<button type="button">Put me on this work</button>' }));
		const { container } = await setup([{ label: 'Doula', names: ['Marisol Terrazas', 'Lena Vasquez'], isGrowing: true, acts }]);

		const names = container.querySelector(':scope dd > span')!.getBoundingClientRect();
		const act = container.querySelector('button')!.getBoundingClientRect();
		expect(act.top).toBeGreaterThanOrEqual(names.bottom);
	});

	it('draws a richer cell in place of a value', async () => {
		await setup([{ label: 'Pregnancy', rich, isWide: true }]);

		await expect.element(page.getByText('37 weeks over a line')).toBeVisible();
	});
});

const headerFacts = (doulas: string): RecordFact[] => [
	{ label: 'Care', value: 'Birth, Active' },
	{ label: 'Doula', value: doulas, isGrowing: true },
	{ label: 'Owed', value: '$750.00' },
	{ label: 'Client since', value: 'Sep 2024' }
];

async function setupInFrame(width: number, facts: RecordFact[], isPacked: boolean) {
	await page.viewport(1920, 900);
	const frame = document.createElement('div');
	frame.style.inlineSize = `${width}px`;
	document.body.append(frame);
	await render(RecordFacts, { props: { facts, isPacked }, target: frame });
	const box = (role: 'term' | 'definition', index: number) => page.getByRole(role).nth(index).element().getBoundingClientRect();
	return { frame, box };
}

describe('RecordFacts, packed (#3213)', () => {
	it('keeps the fact after a list of names beside it in a strip as wide as a page', async () => {
		const { frame, box } = await setupInFrame(1800, headerFacts('Priya Raman'), true);

		const names = page.getByText('Priya Raman').element().getBoundingClientRect();
		const owed = box('term', 2);
		expect(owed.top).toBe(box('term', 0).top);
		expect(owed.left - names.right).toBeLessThan(100);
		frame.remove();
	});

	it('lets a list of names take the room the others leave when the strip is not packed', async () => {
		const { frame, box } = await setupInFrame(1800, headerFacts('Priya Raman'), false);

		const names = page.getByText('Priya Raman').element().getBoundingClientRect();
		expect(box('term', 2).left - names.right).toBeGreaterThan(1000);
		frame.remove();
	});

	it('wraps a long list of names inside its cell at a phone width', async () => {
		const { frame, box } = await setupInFrame(320, headerFacts('Marisol Terrazas and Lena Vasquez'), true);

		const doula = box('definition', 1);
		expect(doula.right).toBeLessThanOrEqual(frame.getBoundingClientRect().right);
		expect(doula.height).toBeGreaterThan(box('definition', 0).height);
		frame.remove();
	});

	it('wraps a long list of names inside its cell, not onto a row of its own, where the row is short', async () => {
		const { frame, box } = await setupInFrame(600, headerFacts('Marisol Terrazas, Lena Vasquez and Priya Raman'), true);

		expect(box('term', 3).top).toBe(box('term', 0).top);
		expect(box('definition', 1).height).toBeGreaterThan(box('definition', 0).height);
		frame.remove();
	});
});
