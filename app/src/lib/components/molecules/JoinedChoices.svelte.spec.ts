import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import JoinedLinks from './harness/JoinedLinks.svelte';
import '#lib/styles/app.css';

const labels = ['First', 'Second', 'Third'];

const top = (name: string) => page.getByRole('link', { name }).element().getBoundingClientRect().top;

const divider = (name: string) => {
	const line = getComputedStyle(page.getByRole('link', { name }).element(), '::before');
	return line.content !== 'none' && (line.borderBlockStartWidth === '1px' || line.borderInlineStartWidth === '1px');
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

	it('rounds every part as its own pill', async () => {
		await render(JoinedLinks, { label: 'Pills', labels, chosen: 'First', isRow: true });

		for (const name of labels) {
			const part = page.getByRole('link', { name }).element();
			expect(Number(getComputedStyle(part).borderRadius.replace('px', ''))).toBeGreaterThanOrEqual(part.getBoundingClientRect().height / 2);
		}
	});

	it('divides a row only while nothing is chosen', async () => {
		const { rerender } = await render(JoinedLinks, { label: 'Row', labels, chosen: '', isRow: true });
		expect(labels.map((name) => divider(name))).toEqual([false, true, true]);

		await rerender({ chosen: 'First' });
		expect(labels.map((name) => divider(name))).toEqual([false, false, false]);
	});

	it('divides the answers of a stack, except beside the chosen one', async () => {
		await render(JoinedLinks, { label: 'Stack', labels, chosen: 'First' });

		expect(labels.map((name) => divider(name))).toEqual([false, false, true]);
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
});
