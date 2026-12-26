/*
 * #2193: one of a Practice's own questions on its own page -- its words,
 * its kind of answer, its answers to choose from on a choice question,
 * and its place in the list.
 */
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { FieldType } from '#lib/planTemplate.js';
import PracticeQuestionForm from './PracticeQuestionForm.svelte';
import { practiceQuestionIds } from './practiceQuestionIds.js';
import { question } from '#testing/question.js';

interface SetupOptions {
	type?: FieldType;
	position?: number;
	isNew?: boolean;
	positionCount?: number;
	isKindLocked?: boolean;
	errorFor?: (id: string) => string | undefined;
}

async function setup({
	type = 'single_select',
	position = 2,
	isNew = false,
	positionCount = 3,
	isKindLocked = false,
	errorFor
}: SetupOptions = {}) {
	const onLabelInput = vi.fn();
	const onTypeChange = vi.fn();
	const onOptionsInput = vi.fn();
	const onPositionChange = vi.fn();
	await render(PracticeQuestionForm, {
		name: 'q',
		type,
		label: 'Pain relief?',
		optionsText: 'None\nEpidural',
		position: isNew ? undefined : position,
		positionCount,
		isKindLocked,
		errorFor,
		onLabelInput,
		onTypeChange,
		onOptionsInput,
		onPositionChange
	});
	return { onLabelInput, onTypeChange, onOptionsInput, onPositionChange };
}

describe('PracticeQuestionForm', () => {
	it("holds the question's words, kind, answers and place, each labeled", async () => {
		await setup();

		await expect.element(page.getByLabelText('Question', { exact: true })).toHaveValue('Pain relief?');
		await expect.poll(() => question('Kind of answer').value()).toBe('single_select');
		await expect.element(page.getByLabelText('Answers to choose from')).toHaveValue('None\nEpidural');
		await expect.element(page.getByLabelText('Place in the list')).toHaveValue('2');
		await expect.element(page.getByText('From 1 at the top to 3.')).toBeVisible();
	});

	it('says each change through its callback', async () => {
		const { onLabelInput, onTypeChange, onOptionsInput, onPositionChange } = await setup();

		await page.getByLabelText('Question', { exact: true }).fill('Pain relief, and when?');
		await question('Kind of answer').choose('Choose several');
		await page.getByLabelText('Answers to choose from').fill('Gas');
		await page.getByLabelText('Place in the list').fill('1');

		expect(onLabelInput).toHaveBeenLastCalledWith('Pain relief, and when?');
		expect(onTypeChange).toHaveBeenCalledWith('multi_select');
		expect(onOptionsInput).toHaveBeenLastCalledWith('Gas');
		expect(onPositionChange).toHaveBeenCalledWith(1);
	});

	it('asks for answers to choose from only on a choice question, and asks a heading for neither them nor a kind', async () => {
		await setup({ type: 'section_header' });

		await expect.element(page.getByLabelText('Heading', { exact: true })).toBeVisible();
		expect(page.getByLabelText('Answers to choose from').query()).toBeNull();
		expect(page.getByRole('radio').elements()).toHaveLength(0);
	});

	it.each([
		{ typed: '99', places: [3] },
		{ typed: '0', places: [] },
		{ typed: 'first', places: [] }
	])('takes a place past the end as the last, and one that is no place as no change ($typed)', async ({ typed, places }) => {
		const { onPositionChange } = await setup();

		await page.getByLabelText('Place in the list').fill(typed);

		expect(onPositionChange.mock.calls.flat()).toEqual(places);
	});

	it('offers no place to choose for a question not yet saved', async () => {
		await setup({ isNew: true });
		expect(page.getByLabelText('Place in the list').query()).toBeNull();
	});

	it('offers no place to choose in a list of one', async () => {
		await setup({ position: 1, positionCount: 1 });
		expect(page.getByLabelText('Place in the list').query()).toBeNull();
	});

	it('keeps a saved Client field to its kind of answer, as a fact', async () => {
		await setup({ isKindLocked: true });

		await expect.element(page.getByText('Choose one')).toBeVisible();
		expect(page.getByRole('radio').elements()).toHaveLength(0);
	});

	it('draws each refusal against its own control', async () => {
		const ids = practiceQuestionIds('q');
		await setup({
			errorFor: (id) => ({ [ids.label]: 'Enter the question', [ids.options]: 'Enter the answers' })[id]
		});

		await expect.element(page.getByText('Enter the question')).toBeVisible();
		await expect.element(page.getByText('Enter the answers')).toBeVisible();
		await expect.element(page.getByLabelText('Question', { exact: true })).toHaveAttribute('aria-invalid', 'true');
	});
});
