import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { LabeledValue } from '#lib/roles.js';
import Select from './Select.svelte';

interface SetupOptions {
	options?: readonly (string | LabeledValue)[];
	value?: string;
	placeholder?: string;
	disabled?: boolean;
	required?: boolean;
	invalid?: boolean;
	describedBy?: string;
	ariaLabel?: string;
	name?: string;
	id?: string;
	onChange?: (value: string) => void;
}

async function setup({
	options = ['Home', 'Hospital', 'Birth center'],
	value,
	placeholder,
	disabled,
	required,
	invalid,
	describedBy,
	ariaLabel,
	name,
	id,
	onChange
}: SetupOptions = {}) {
	await render(Select, { options, value, placeholder, disabled, required, invalid, describedBy, ariaLabel, name, id, onChange });
}

describe('Select.svelte', () => {
	it('renders an option for each entry in options', async () => {
		await setup();

		await expect.element(page.getByRole('combobox').getByRole('option', { name: 'Home' })).toBeInTheDocument();
		await expect.element(page.getByRole('combobox').getByRole('option', { name: 'Hospital' })).toBeInTheDocument();
		await expect
			.element(page.getByRole('combobox').getByRole('option', { name: 'Birth center' }))
			.toBeInTheDocument();
	});

	// #263: the Practice-wide schedule's Doula filter stores a staff id and
	// shows a person's name, and two Doulas at one agency can share a name
	// -- so an option's stored value and its word are not always the same
	// string.
	it('takes a value/label pair as well as a bare string, storing the value and showing the label', async () => {
		const onChange = vi.fn();
		await setup({
			options: [
				{ value: 'staff-1', label: 'Bo Ng' },
				{ value: 'staff-2', label: 'Bo Ng (postpartum)' }
			],
			onChange
		});

		await expect
			.element(page.getByRole('combobox').getByRole('option', { name: 'Bo Ng', exact: true }))
			.toBeInTheDocument();
		await page.getByRole('combobox').selectOptions('Bo Ng (postpartum)');
		expect(onChange).toHaveBeenCalledWith('staff-2');
	});

	it('selects the option matching the bound value', async () => {
		await setup({ value: 'Hospital' });

		await expect.element(page.getByRole('combobox')).toHaveValue('Hospital');
	});

	it('updates the bound value when the user picks an option', async () => {
		await setup();

		await page.getByRole('combobox').selectOptions('Hospital');

		await expect.element(page.getByRole('combobox')).toHaveValue('Hospital');
	});

	it('renders a disabled placeholder option when placeholder is set', async () => {
		await setup({ placeholder: 'Choose a location' });

		const placeholderOption = page.getByRole('option', { name: 'Choose a location' });
		await expect.element(placeholderOption).toBeInTheDocument();
		await expect.element(placeholderOption).toBeDisabled();
	});

	it('omits the placeholder option when placeholder is not set', async () => {
		await setup();

		await expect.element(page.getByRole('option', { name: 'Choose a location' })).not.toBeInTheDocument();
	});

	it('takes its accessible name from ariaLabel when no label wraps it', async () => {
		await setup({ ariaLabel: 'Field type' });

		await expect.element(page.getByRole('combobox', { name: 'Field type' })).toBeVisible();
	});

	it('disables the control when disabled is true', async () => {
		await setup({ disabled: true });

		await expect.element(page.getByRole('combobox')).toBeDisabled();
	});

	it('marks the control invalid when invalid is true', async () => {
		await setup({ invalid: true });

		await expect.element(page.getByRole('combobox')).toHaveAttribute('aria-invalid', 'true');
	});

	it('marks the control valid when invalid is false', async () => {
		await setup({ invalid: false });

		await expect.element(page.getByRole('combobox')).toHaveAttribute('aria-invalid', 'false');
	});

	it('associates an external error message via describedBy', async () => {
		await setup({ describedBy: 'location-error' });

		await expect.element(page.getByRole('combobox')).toHaveAttribute('aria-describedby', 'location-error');
	});

	it('generates an id when none is supplied', async () => {
		await setup({ options: ['Home'] });

		await expect.element(page.getByRole('combobox')).toHaveAttribute('id');
	});

	it('uses a supplied id instead of generating one', async () => {
		await setup({ id: 'location' });

		await expect.element(page.getByRole('combobox')).toHaveAttribute('id', 'location');
	});

	it('sets the name attribute when supplied', async () => {
		await setup({ name: 'location' });

		await expect.element(page.getByRole('combobox')).toHaveAttribute('name', 'location');
	});

	it('marks the control required when required is true', async () => {
		await setup({ required: true });

		await expect.element(page.getByRole('combobox')).toHaveAttribute('required');
	});

	// The callback form `bind:value` cannot serve: a caller rendering one
	// select per entry in a Practice's own field list (#466) has no
	// separate variable to bind each one to.
	it('reports what was chosen when a caller passes onChange', async () => {
		const onChange = vi.fn();
		await setup({ onChange });

		await page.getByRole('combobox').selectOptions('Hospital');

		expect(onChange).toHaveBeenCalledWith('Hospital');
	});

	it('changes without a caller listening', async () => {
		await setup();

		await page.getByRole('combobox').selectOptions('Hospital');

		await expect.element(page.getByRole('combobox')).toHaveValue('Hospital');
	});

	it('chooses as a filter pill the way a form field does', async () => {
		const onChange = vi.fn();
		const { container } = await render(Select, { options: ['Any Doula', 'Priya Raman'], ariaLabel: 'Doula', pill: true, onChange });

		await page.getByRole('combobox', { name: 'Doula' }).selectOptions('Priya Raman');

		expect(onChange).toHaveBeenCalledWith('Priya Raman');
		expect(container.querySelector('select.pill')).not.toBeNull();
	});
});
