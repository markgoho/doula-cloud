/*
 * #2193: a Practice's own questions as GOV.UK's "Add another" list -- a
 * row per question with its kind of answer and a Change, and one "Add a
 * question". A reader who may not change the list reads the same rows
 * with neither.
 */
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PracticeQuestionList, { type ListedQuestion } from './PracticeQuestionList.svelte';

const questions: ListedQuestion[] = [
	{ id: 'a', type: 'long_text', label: 'Who do you want in the room?' },
	{ id: 'b', type: 'section_header', label: 'After the birth' },
	{ id: 'c', type: 'checkbox', label: '' }
];

interface SetupOptions {
	list?: ListedQuestion[];
	isReadOnly?: boolean;
}

async function setup({ list = questions, isReadOnly = false }: SetupOptions = {}) {
	await render(PracticeQuestionList, {
		questions: list,
		emptyMessage: 'No questions yet.',
		changeHref: isReadOnly ? undefined : (question: ListedQuestion) => `/questions/${question.id}`,
		addHref: isReadOnly ? undefined : '/questions/kind'
	});
}

describe('PracticeQuestionList', () => {
	it('lists each question with the human name of its kind of answer', async () => {
		await setup();

		await expect.element(page.getByRole('link', { name: /^Who do you want in the room\?/ })).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^After the birth/ })).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Untitled question/ })).toBeVisible();
		await expect.element(page.getByText('Long answer')).toBeVisible();
		await expect.element(page.getByText('Section heading')).toBeVisible();
		await expect.element(page.getByText('Yes or no')).toBeVisible();
	});

	it("makes each row a link to the question's own page, named by its question and kind", async () => {
		await setup();

		const rows = page.getByRole('list').getByRole('link');
		expect(rows.elements()).toHaveLength(3);
		await expect.element(rows.first()).toHaveAttribute('href', '/questions/a');
		await expect.element(rows.first()).toHaveAccessibleName(/Who do you want in the room\?/);
		await expect.element(rows.last()).toHaveAttribute('href', '/questions/c');
		await expect.element(rows.last()).toHaveAccessibleName(/Untitled question/);
	});

	it('has one way to add a question, to the page that asks its kind', async () => {
		await setup();

		await expect.element(page.getByRole('link', { name: 'Add a question' })).toHaveAttribute('href', '/questions/kind');
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('says the list is empty, and still offers the add', async () => {
		await setup({ list: [] });

		await expect.element(page.getByText('No questions yet.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Add a question' })).toBeVisible();
	});

	it('draws no Change and no add for a reader who may not change the list', async () => {
		await setup({ isReadOnly: true });

		await expect.element(page.getByText('Long answer')).toBeVisible();
		expect(page.getByRole('link').elements()).toHaveLength(0);
	});
});
