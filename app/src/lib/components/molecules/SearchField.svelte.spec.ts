import { page } from 'vitest/browser';
import { userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import SearchField from './SearchField.svelte';

interface SetupOptions {
	value?: string;
	size?: 'page' | 'list';
	result?: string;
	isSent?: boolean;
	hasOnClear?: boolean;
}

async function setup({ value = '', size, result, isSent = false, hasOnClear = false }: SetupOptions = {}) {
	const onInput = vi.fn();
	const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
	const onClear = vi.fn();
	await render(SearchField, {
		label: 'Find a person by name',
		value,
		onInput,
		size,
		result,
		onSubmit: isSent ? onSubmit : undefined,
		onClear: hasOnClear ? onClear : undefined
	});
	return { onInput, onSubmit, onClear };
}

const box = () => page.getByRole('searchbox', { name: 'Find a person by name' });
const clear = () => page.getByRole('button', { name: 'Clear search' });
const send = () => page.getByRole('button', { name: 'Search', exact: true });

describe('SearchField', () => {
	it('is a search with a visible label, no send button and no clear control while empty', async () => {
		await setup();

		await expect.element(page.getByRole('search')).toBeVisible();
		await expect.element(page.getByText('Find a person by name')).toBeVisible();
		await expect.element(box()).toBeVisible();
		await expect.element(send()).not.toBeInTheDocument();
		await expect.element(clear()).not.toBeInTheDocument();
	});

	it('announces nothing until the person types', async () => {
		const { onInput } = await setup({ result: '3 people' });
		await expect.element(page.getByRole('status')).toHaveTextContent('');

		await box().fill('mi');

		expect(onInput).toHaveBeenCalledWith('mi');
		await expect.element(page.getByRole('status')).toHaveTextContent('3 people');
	});

	it.each([true, false])('clears, keeps focus in the field, and tells the caller (with onClear: %s)', async (hasOnClear) => {
		const { onInput, onClear } = await setup({ value: 'mi', hasOnClear });

		await clear().click();

		expect(onInput).toHaveBeenCalledWith('');
		expect(onClear).toHaveBeenCalledTimes(hasOnClear ? 1 : 0);
		await expect.element(box()).toHaveFocus();
	});

	it('sends from the magnifier and from Enter at the page size', async () => {
		const { onSubmit } = await setup({ size: 'page', isSent: true, value: 'mi' });

		await send().click();
		(box().element() as HTMLInputElement).focus();
		await userEvent.keyboard('{Enter}');

		expect(onSubmit).toHaveBeenCalledTimes(2);
	});

	it('does not leave the page on Enter at the list size', async () => {
		await setup({ value: 'mi' });
		let isStopped = false;
		document.addEventListener('submit', (event) => (isStopped = event.defaultPrevented), { once: true });

		(box().element() as HTMLInputElement).focus();
		await userEvent.keyboard('{Enter}');

		expect(isStopped).toBe(true);
	});
});
