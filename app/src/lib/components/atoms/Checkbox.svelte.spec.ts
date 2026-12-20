import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Checkbox from './Checkbox.svelte';
import type { Properties } from './Checkbox.types.js';
import { componentOf } from '#testing/componentOf.js';

type SetupOptions = Partial<Omit<Properties, 'onChange'>>;

async function setup({ checked = false, ...rest }: SetupOptions = {}) {
	const onChange = vi.fn();
	await render(componentOf<Properties>(Checkbox), { checked, onChange, ...rest });
	return { onChange };
}

describe('Checkbox.svelte', () => {
	it('renders a checkbox reflecting the given checked state', async () => {
		await setup({ checked: true });

		await expect.element(page.getByRole('checkbox')).toBeChecked();
	});

	it('calls onChange with the new checked value when clicked', async () => {
		const { onChange } = await setup({ checked: false });

		await page.getByRole('checkbox').click();

		expect(onChange).toHaveBeenCalledWith(true);
	});

	it('auto-generates a distinct id per instance, so external labels can target each safely', async () => {
		const { unmount } = await render(Checkbox, { checked: false, onChange: vi.fn() });
		const firstId = page.getByRole('checkbox').element().id;
		await unmount();

		await render(Checkbox, { checked: false, onChange: vi.fn() });
		const secondId = page.getByRole('checkbox').element().id;

		expect(firstId).not.toBe('');
		expect(secondId).not.toBe(firstId);
	});

	it('carries the caller-supplied value a form submits when it is checked', async () => {
		await setup({ name: 'owes', value: 'true', checked: true });

		await expect.element(page.getByRole('checkbox')).toHaveAttribute('value', 'true');
	});

	it('carries no value of its own when none is given, so a form submits the browser\'s "on"', async () => {
		await setup({ name: 'owes', checked: true });

		await expect.element(page.getByRole('checkbox')).not.toHaveAttribute('value');
	});

	it('accepts a caller-supplied id', async () => {
		await setup({ id: 'consent-photos' });

		await expect.element(page.getByRole('checkbox')).toHaveAttribute('id', 'consent-photos');
	});

	it('reflects disabled', async () => {
		await setup({ disabled: true });

		await expect.element(page.getByRole('checkbox')).toBeDisabled();
	});

	it('reflects required', async () => {
		await setup({ required: true });

		await expect.element(page.getByRole('checkbox')).toHaveAttribute('required');
	});

	it('sets aria-invalid=false by default', async () => {
		await setup();

		await expect.element(page.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'false');
	});

	it('sets aria-invalid=true when invalid', async () => {
		await setup({ invalid: true });

		await expect.element(page.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true');
	});

	it('wires aria-describedby to an external error message for accessible announcement', async () => {
		await setup({ invalid: true, describedBy: 'consent-error' });

		await expect
			.element(page.getByRole('checkbox'))
			.toHaveAttribute('aria-describedby', 'consent-error');
	});

	it('omits aria-describedby when not provided', async () => {
		await setup();

		await expect.element(page.getByRole('checkbox')).not.toHaveAttribute('aria-describedby');
	});

	it('defaults to the native checkbox role', async () => {
		await setup();

		await expect.element(page.getByRole('checkbox')).not.toHaveAttribute('role');
	});

	it('exposes the switch role when variant is "toggle"', async () => {
		await setup({ variant: 'toggle' });

		await expect.element(page.getByRole('switch')).toBeInTheDocument();
	});

	it('reflects checked state for the toggle variant', async () => {
		await setup({ variant: 'toggle', checked: true });

		await expect.element(page.getByRole('switch')).toBeChecked();
	});

	it('calls onChange with the new checked value when the toggle variant is clicked', async () => {
		const { onChange } = await setup({ variant: 'toggle', checked: false });

		await page.getByRole('switch').click();

		expect(onChange).toHaveBeenCalledWith(true);
	});
});
