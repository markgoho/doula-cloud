import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SwapEntry from './SwapEntry.svelte';

const text = (value: string) => createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));

function setup(isOpen: boolean) {
	return render(SwapEntry, {
		props: {
			id: 'visit-1',
			isOpen,
			facts: text('Thu Dec 10, 2:00pm'),
			body: text('The note'),
			form: text('The form')
		}
	});
}

describe('SwapEntry.svelte', () => {
	it('draws the facts and the body, and no form, while closed', async () => {
		await setup(false);

		await expect.element(page.getByText('Thu Dec 10, 2:00pm')).toBeVisible();
		await expect.element(page.getByText('The note')).toBeVisible();
		expect(page.getByText('The form').elements()).toHaveLength(0);
	});

	it('keeps the facts and puts the form in the body place while open', async () => {
		await setup(true);

		await expect.element(page.getByText('Thu Dec 10, 2:00pm')).toBeVisible();
		await expect.element(page.getByText('The form')).toBeVisible();
		expect(page.getByText('The note').elements()).toHaveLength(0);
	});

	it('can be landed on by its id, without joining the tab order', async () => {
		await setup(false);

		const entry = document.querySelector<HTMLElement>('#visit-1')!;
		entry.focus();
		expect(document.activeElement).toBe(entry);
		expect(entry.tabIndex).toBe(-1);
	});
});
