import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { describe, expect, it, vi } from 'vitest';
import ClientFieldAnswers from './ClientFieldAnswers.svelte';
import { clientFieldTargetId } from './ClientFieldAnswers.types.js';
import type { Field } from '#lib/clientFieldTemplate.js';
import type { FieldValue } from '#lib/intakeDraft.svelte.js';

const fields: Field[] = [
	{ id: 'allergies', type: 'short_text', label: 'Allergies', order: 0, archived: false },
	{ id: 'hopes', type: 'long_text', label: 'Hopes for the birth', order: 1, archived: false },
	{
		id: 'birthplace',
		type: 'single_select',
		label: 'Planned place of birth',
		options: ['Home', 'Birth center'],
		order: 2,
		archived: false
	},
	{
		id: 'attendees',
		type: 'multi_select',
		label: 'Who else is expected',
		options: ['Partner', 'Mother'],
		order: 3,
		archived: false
	},
	{ id: 'photos', type: 'checkbox', label: 'Consents to photographs', order: 4, archived: false }
];

async function setup(values: Record<string, FieldValue> = {}) {
	const onChange = vi.fn();
	await render(ClientFieldAnswers, { fields, values, onChange, idPrefix: 'intake-field-0' });
	return { onChange };
}

/* A box is found inside its own question's group, as a screen reader
   meets it: the legend names the question, the label the option. */
function attendeesGroup() {
	return page.getByRole('group', { name: 'Who else is expected' });
}

function birthplaceGroup() {
	return page.getByRole('group', { name: 'Planned place of birth' });
}

describe('ClientFieldAnswers', () => {
	it('asks every field the Practice defined, by its own label', async () => {
		await setup();

		await expect.element(page.getByLabelText('Allergies')).toBeVisible();
		await expect.element(page.getByLabelText('Hopes for the birth')).toBeVisible();
		await expect.element(birthplaceGroup()).toBeVisible();
		await expect.element(page.getByLabelText('Consents to photographs')).toBeVisible();
	});

	it('shows the answers already collected', async () => {
		await setup({ allergies: 'Peanuts', hopes: 'To move around freely' });

		await expect.element(page.getByLabelText('Allergies')).toHaveValue('Peanuts');
		await expect.element(page.getByLabelText('Hopes for the birth')).toHaveValue(
			'To move around freely'
		);
	});

	it('reports a short-text answer under its field id', async () => {
		const { onChange } = await setup();

		await page.getByLabelText('Allergies').fill('Peanuts');

		expect(onChange).toHaveBeenCalledWith('allergies', 'Peanuts');
	});

	it('reports a long-text answer under its field id', async () => {
		const { onChange } = await setup();

		await page.getByLabelText('Hopes for the birth').fill('Quiet');

		expect(onChange).toHaveBeenCalledWith('hopes', 'Quiet');
	});

	it('reports a single choice', async () => {
		const { onChange } = await setup();

		await birthplaceGroup().getByRole('radio', { name: 'Home' }).click();

		expect(onChange).toHaveBeenCalledWith('birthplace', 'Home');
	});

	it('shows a single choice as one radio per option, in order, none checked until one is chosen', async () => {
		await setup();

		const radios = birthplaceGroup().getByRole('radio').elements() as HTMLInputElement[];
		expect(radios.map((radio) => radio.value)).toEqual(['Home', 'Birth center']);
		expect(radios.some((radio) => radio.checked)).toBe(false);
		await expect.element(page.getByRole('button', { name: 'Clear answer' })).not.toBeInTheDocument();
	});

	it('takes a single choice back, and puts focus on the first option', async () => {
		const { onChange } = await setup({ birthplace: 'Birth center' });
		await expect.element(birthplaceGroup().getByRole('radio', { name: 'Birth center' })).toBeChecked();

		await page.getByRole('button', { name: 'Clear answer: Planned place of birth' }).click();

		expect(onChange).toHaveBeenCalledWith('birthplace', '');
		await expect.element(birthplaceGroup().getByRole('radio', { name: 'Home' })).toHaveFocus();
	});

	it('checks no radio for a stored answer the question no longer offers', async () => {
		await setup({ birthplace: 'Yurt' });

		await expect.element(birthplaceGroup().getByRole('radio', { checked: true })).not.toBeInTheDocument();
	});

	it('groups a multi-select under its own question', async () => {
		await setup();

		await expect.element(page.getByRole('group', { name: 'Who else is expected' })).toBeVisible();
	});

	it('adds a choice to a multi-select', async () => {
		const { onChange } = await setup({ attendees: ['Partner'] });

		await attendeesGroup().getByLabelText('Mother').click();

		expect(onChange).toHaveBeenCalledWith('attendees', ['Partner', 'Mother']);
	});

	it('takes a choice back out of a multi-select', async () => {
		const { onChange } = await setup({ attendees: ['Partner', 'Mother'] });

		await attendeesGroup().getByLabelText('Partner').click();

		expect(onChange).toHaveBeenCalledWith('attendees', ['Mother']);
	});

	it('reads a multi-select value that is not a list as nothing chosen', async () => {
		const { onChange } = await setup({ attendees: 'Partner' });

		await attendeesGroup().getByLabelText('Mother').click();

		expect(onChange).toHaveBeenCalledWith('attendees', ['Mother']);
	});

	it('keeps a stored choice the question no longer offers', async () => {
		const { onChange } = await setup({ attendees: ['Doula'] });

		await attendeesGroup().getByLabelText('Partner').click();

		expect(onChange).toHaveBeenCalledWith('attendees', ['Partner', 'Doula']);
	});

	it('reports a checkbox as ticked or not', async () => {
		const { onChange } = await setup();

		await page.getByLabelText('Consents to photographs').click();

		expect(onChange).toHaveBeenCalledWith('photos', true);
	});

	it('shows a checkbox that is already ticked', async () => {
		await setup({ photos: true });

		await expect.element(page.getByLabelText('Consents to photographs')).toBeChecked();
	});

	it('carries no autocomplete token on a Client-about field', async () => {
		await setup();

		await expect.element(page.getByLabelText('Allergies')).toHaveAttribute('autocomplete', 'off');
	});

	it('draws a refused answer’s message under the label of the field it names, and under no other', async () => {
		await render(ClientFieldAnswers, {
			fields,
			values: {},
			onChange: vi.fn(),
			idPrefix: 'intake-field-0',
			errors: {
				allergies: 'Allergies are too long',
				hopes: 'Hopes are too long',
				birthplace: 'Choose a place',
				attendees: 'Choose who is expected',
				photos: 'Answer the consent'
			}
		});

		for (const message of ['Allergies are too long', 'Hopes are too long', 'Choose a place', 'Choose who is expected', 'Answer the consent']) {
			await expect.element(page.getByText(message)).toBeVisible();
		}
		await expect.element(page.getByLabelText('Allergies')).toBeInvalid();
	});

	it('draws no message where no error is given', async () => {
		await setup();

		expect(page.getByRole('alert').elements()).toHaveLength(0);
	});

	it('renders a question with no options rather than refusing to render', async () => {
		const onChange = vi.fn();
		await render(ClientFieldAnswers, {
			fields: [
				{ id: 'empty', type: 'single_select', label: 'Nothing to choose', order: 0, archived: false },
				{ id: 'none', type: 'multi_select', label: 'Nothing to tick', order: 1, archived: false }
			],
			values: {},
			onChange,
			idPrefix: 'intake-field-0'
		});

		await expect.element(page.getByRole('group', { name: 'Nothing to choose' })).toBeVisible();
		await expect.element(page.getByRole('group', { name: 'Nothing to tick' })).toBeVisible();
	});
});

describe('clientFieldTargetId', () => {
	it.each([
		['the control itself', { type: 'short_text' }, 'intake-field-0-q'],
		['the control itself, whatever options an older type left', { type: 'short_text', options: ['Home'] }, 'intake-field-0-q'],
		['the first radio', { type: 'single_select', options: ['Home'] }, 'intake-field-0-q-Home'],
		['the first box', { type: 'multi_select', options: ['Home'] }, 'intake-field-0-q-Home']
	] as const)('is %s', (_, asked, expected) => {
		const field: Field = { id: 'q', label: 'Question', order: 0, archived: false, type: asked.type };
		if ('options' in asked) field.options = [...asked.options];

		expect(clientFieldTargetId('intake-field-0', field)).toBe(expected);
	});
});
