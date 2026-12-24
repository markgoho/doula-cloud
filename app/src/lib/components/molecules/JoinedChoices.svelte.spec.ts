import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import JoinedLinks from './harness/JoinedLinks.svelte';
import '#lib/styles/app.css';

const labels = ['First', 'Second', 'Third'];

const top = (name: string) => page.getByRole('link', { name }).element().getBoundingClientRect().top;

const radii = (name: string) => {
	const style = getComputedStyle(page.getByRole('link', { name }).element());
	return [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map((radius) => radius !== '0px');
};

describe('JoinedChoices', () => {
	it('names the box as a group where it is given a label', async () => {
		await render(JoinedLinks, { label: 'Which Clients', labels, chosen: 'First', isRow: true });

		await expect.element(page.getByRole('group', { name: 'Which Clients' })).toBeVisible();
	});

	it('draws the parts in one row', async () => {
		await page.viewport(1280, 800);
		await render(JoinedLinks, { label: 'Row', labels, chosen: 'First', isRow: true });

		expect(new Set(labels.map((name) => top(name))).size).toBe(1);
	});

	it('stacks the parts when it is not a row', async () => {
		await page.viewport(1280, 800);
		await render(JoinedLinks, { label: 'Stack', labels, chosen: 'First' });

		expect(new Set(labels.map((name) => top(name))).size).toBe(3);
	});

	it('rings the chosen part inside its edge, so it is a shape and not only a color', async () => {
		await render(JoinedLinks, { label: 'Ring', labels, chosen: 'First', isRow: true });

		expect(getComputedStyle(page.getByRole('link', { name: 'First' }).element()).boxShadow).not.toBe('none');
		expect(getComputedStyle(page.getByRole('link', { name: 'Second' }).element()).boxShadow).toBe('none');
	});

	it('rounds the corners of the part in each corner of a stack, so its ring follows the box', async () => {
		await page.viewport(1280, 800);
		await render(JoinedLinks, { label: 'Stack', labels, chosen: 'First' });

		expect(radii('First')).toEqual([true, true, false, false]);
		expect(radii('Second')).toEqual([false, false, false, false]);
		expect(radii('Third')).toEqual([false, false, true, true]);
	});

	it('rounds the corners of the first and last part of a row', async () => {
		await page.viewport(1280, 800);
		await render(JoinedLinks, { label: 'Row', labels, chosen: 'First', isRow: true });

		expect(radii('First')).toEqual([true, false, false, true]);
		expect(radii('Second')).toEqual([false, false, false, false]);
		expect(radii('Third')).toEqual([false, true, true, false]);
	});

	it('rounds the part in each corner of a row that wrapped, wherever the wrap fell', async () => {
		await page.viewport(320, 800);
		const long: [string, string, string] = ['Medicaid Managed Care plan', 'Commercial insurance', 'Private pay by the Client'];
		await render(JoinedLinks, { label: 'Wrapped', labels: long, chosen: long[0], isRow: true });

		await expect.poll(() => radii(long[0])).toEqual([true, true, false, false]);
		expect(radii(long[1])).toEqual([false, false, false, false]);
		expect(radii(long[2])).toEqual([false, false, true, true]);
	});

	it('keeps a row that is too wide for its place inside the box, at 320px', async () => {
		await page.viewport(320, 800);
		const long: [string, string, string] = ['Medicaid Managed Care plan', 'Commercial insurance', 'Private pay by the Client'];
		await render(JoinedLinks, { label: 'Wrap', labels: long, chosen: long[0], isRow: true });

		const box = page.getByRole('group', { name: 'Wrap' }).element().getBoundingClientRect();
		for (const name of long) {
			expect(page.getByRole('link', { name }).element().getBoundingClientRect().right).toBeLessThanOrEqual(box.right);
		}
	});

	it('marks the corners again when parts rewrap inside a box of the same size', async () => {
		await page.viewport(1280, 800);
		await render(JoinedLinks, { label: 'Rewrap', labels, chosen: 'First', isRow: true });
		const box = page.getByRole('group', { name: 'Rewrap' }).element() as HTMLElement;
		const parts = labels.map((name) => page.getByRole('link', { name }).element() as HTMLElement);
		box.style.inlineSize = '300px';
		for (const [index, part] of parts.entries()) part.style.flexBasis = index === 0 ? '60%' : '45%';
		await expect.poll(() => radii('Second')).toEqual([false, false, false, true]);
		const height = box.getBoundingClientRect().height;

		parts[0]!.style.flexBasis = '30%';

		await expect.poll(() => radii('Second')).toEqual([false, true, false, false]);
		expect(box.getBoundingClientRect().height).toBe(height);
	});
});
