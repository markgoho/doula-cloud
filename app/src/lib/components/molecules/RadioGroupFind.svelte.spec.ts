import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { WORK_STATE_NAMES } from '#lib/workStates.js';
import RadioGroup from './RadioGroup.svelte';
import '#lib/styles/app.css';

const ROSTER = ['Renata Alvarez', 'Maya Okonkwo', 'Priya Raman', 'Lena Vasquez', 'Gwen Abara', 'Tasha Bell', 'Ana Ramos'];
const asOptions = (names: readonly string[]) => names.map((name) => ({ value: name, label: name }));

async function setup({ names = ROSTER, value }: { names?: readonly string[]; value?: string } = {}) {
	const onChange = vi.fn();
	const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
	document.addEventListener('submit', onSubmit, { once: true });
	const { rerender } = await render(RadioGroup, { legend: 'Doula', name: 'doula', findLabel: 'Find a Doula', options: asOptions(names), value, onChange });
	return { onChange, onSubmit, rerender };
}

const box = () => page.getByRole('searchbox', { name: 'Find a Doula' });
const drawn = () => page.getByRole('radio').elements().map((radio) => (radio as HTMLInputElement).value);
const note = () => page.getByRole('status');

describe('RadioGroup with answers typed to find', () => {
	it('draws every answer and no box up to five', async () => {
		await setup({ names: ROSTER.slice(0, 5) });

		expect(drawn()).toEqual(ROSTER.slice(0, 5));
		await expect.element(box()).not.toBeInTheDocument();
	});

	it('draws the first five past five, says how many are left, and finds the others by a word', async () => {
		const { onChange } = await setup();
		expect(drawn()).toEqual(ROSTER.slice(0, 5));
		await expect.element(note()).toHaveTextContent('2 more');

		await box().fill('ram');
		expect(drawn()).toEqual(['Priya Raman', 'Ana Ramos']);
		await expect.element(note()).toHaveTextContent('');

		await page.getByRole('radio', { name: 'Ana Ramos' }).click({ force: true });
		expect(onChange).toHaveBeenCalledWith('Ana Ramos');
	});

	it('finds a name with an accent by plain letters', async () => {
		await setup({ names: [...ROSTER, 'José Muñoz'] });

		await box().fill('jose mun');

		expect(drawn()).toEqual(['José Muñoz']);
	});

	it('keeps the chosen answer on the screen, whatever is typed', async () => {
		await setup({ value: 'Tasha Bell' });
		expect(drawn()).toEqual([...ROSTER.slice(0, 5), 'Tasha Bell']);

		await box().fill('zz');

		expect(drawn()).toEqual(['Tasha Bell']);
		await expect.element(note()).toHaveTextContent('No match');
	});

	it('draws no answer of a long list until something is typed', async () => {
		await setup({ names: WORK_STATE_NAMES });
		expect(drawn()).toEqual([]);

		await box().fill('new y');

		expect(drawn()).toEqual(['New York']);
	});

	it.each([
		{ typed: 'gwen', picked: ['Gwen Abara'] },
		{ typed: 'ram', picked: [] },
		{ typed: ' ', picked: [] }
	])('picks on Enter only where one answer is left ($typed)', async ({ typed, picked }) => {
		const { onChange, onSubmit } = await setup();
		await box().fill(typed);

		await userEvent.keyboard('{End}{Enter}');

		expect(onChange.mock.calls.flat()).toEqual(picked);
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it('passes over the hidden answers with the arrow keys', async () => {
		const { onChange } = await setup();
		await box().fill('a');
		expect(drawn()).toEqual(['Renata Alvarez', 'Gwen Abara', 'Ana Ramos']);

		(page.getByRole('radio', { name: 'Renata Alvarez' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowDown}');

		expect(onChange).toHaveBeenCalledWith('Gwen Abara');
	});
});

describe('where a refusal points', () => {
	it.each([{ names: ROSTER.slice(0, 5), role: 'radio' }, { names: ROSTER, role: 'searchbox' }] as const)('is the first $role', async ({ names, role }) => {
		await render(RadioGroup, { legend: 'Doula', findLabel: 'Find a Doula', fieldId: 'who', options: asOptions(names), value: undefined, onChange: vi.fn() });

		await expect.element(page.getByRole(role).first()).toHaveAttribute('id', 'who');
	});
});
