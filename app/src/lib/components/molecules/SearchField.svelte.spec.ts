import { page } from 'vitest/browser';
import { userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import SearchField from './SearchField.svelte';

interface SetupOptions {
	value?: string;
	result?: string;
	isSent?: boolean;
}

async function setup({ value = '', result, isSent = false }: SetupOptions = {}) {
	const onInput = vi.fn();
	const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
	await render(SearchField, {
		label: 'Find a person by name',
		value,
		onInput,
		result,
		onSubmit: isSent ? onSubmit : undefined
	});
	return { onInput, onSubmit };
}

const box = () => page.getByRole('searchbox', { name: 'Find a person by name' });
const clear = () => page.getByRole('button', { name: 'Clear search' });

describe('SearchField', () => {
	it('is a search with a visible label and no clear control while empty', async () => {
		await setup();

		await expect.element(page.getByRole('search')).toBeVisible();
		await expect.element(page.getByText('Find a person by name')).toBeVisible();
		await expect.element(box()).toBeVisible();
		await expect.element(clear()).not.toBeInTheDocument();
	});

	it('announces nothing until the person types', async () => {
		const { onInput } = await setup({ result: '3 people' });
		await expect.element(page.getByRole('status')).toHaveTextContent('');

		await box().fill('mi');

		expect(onInput).toHaveBeenCalledWith('mi');
		await expect.element(page.getByRole('status')).toHaveTextContent('3 people');
	});

	it('clears, and keeps focus in the field', async () => {
		const { onInput } = await setup({ value: 'mi' });

		await clear().click();

		expect(onInput).toHaveBeenCalledWith('');
		await expect.element(box()).toHaveFocus();
	});

	it('tells the caller on Enter', async () => {
		const { onSubmit } = await setup({ isSent: true, value: 'mi' });

		(box().element() as HTMLInputElement).focus();
		await userEvent.keyboard('{Enter}');

		expect(onSubmit).toHaveBeenCalledOnce();
	});

	it('does not leave the page on Enter', async () => {
		await setup({ value: 'mi' });
		let isStopped = false;
		document.addEventListener('submit', (event) => (isStopped = event.defaultPrevented), { once: true });

		(box().element() as HTMLInputElement).focus();
		await userEvent.keyboard('{Enter}');

		expect(isStopped).toBe(true);
	});
});
