/*
 * #2193, #3617: a Practice's own questions as they are asked. A section
 * heading is a heading with its questions under it, each row its words
 * with the kind of answer under them, and a row or a heading opens that
 * question. A reader who may not change the list reads the same list with
 * nothing to open.
 */
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PracticeQuestionList from './PracticeQuestionList.svelte';
import type { ListedQuestion } from './PracticeQuestionList.types.js';

const questions: ListedQuestion[] = [
	{ id: 'a', type: 'long_text', label: 'Who do you want in the room?' },
	{ id: 'b', type: 'section_header', label: 'After the birth' },
	{ id: 'c', type: 'checkbox', label: '' },
	{ id: 'd', type: 'section_header', label: '' }
];

interface SetupOptions {
	list?: ListedQuestion[];
	isReadOnly?: boolean;
}

async function setup({ list = questions, isReadOnly = false }: SetupOptions = {}) {
	await render(PracticeQuestionList, {
		questions: list,
		emptyMessage: 'No questions yet.',
		changeHref: isReadOnly ? undefined : (question: ListedQuestion) => `/questions/${question.id}`
	});
}

describe('PracticeQuestionList', () => {
	it('lists each question with the human name of its kind of answer', async () => {
		await setup();

		await expect.element(page.getByRole('link', { name: /^Who do you want in the room\?/ })).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Untitled question/ }).first()).toBeVisible();
		await expect.element(page.getByText('Long answer')).toBeVisible();
		await expect.element(page.getByText('Yes or no')).toBeVisible();
	});

	it("shows a question's choices only where a reader decides on the list (#4636)", async () => {
		const choice: ListedQuestion = { id: 'e', type: 'single_select', label: 'Where?', options: ['Home', 'Hospital'] };
		const { rerender } = await render(PracticeQuestionList, { questions: [choice], emptyMessage: '', isOptionsShown: true });
		await expect.element(page.getByText('Choose one: Home, Hospital')).toBeVisible();

		await rerender({ isOptionsShown: false });
		await expect.element(page.getByText('Choose one', { exact: true })).toBeVisible();
	});

	it('draws a section heading as a heading, with its questions under it', async () => {
		await setup();

		const heading = page.getByRole('heading', { level: 3, name: 'After the birth' });
		await expect.element(heading).toBeVisible();
		await expect.element(heading.getByRole('link')).toHaveAttribute('href', '/questions/b');
		expect(page.getByText('Section heading').elements()).toHaveLength(0);
		expect(page.getByRole('list').elements()).toHaveLength(2);
	});

	it("makes each row a link to the question's own drawer, named by its question and kind", async () => {
		await setup();

		const rows = page.getByRole('list').getByRole('link');
		expect(rows.elements()).toHaveLength(2);
		await expect.element(rows.first()).toHaveAttribute('href', '/questions/a');
		await expect.element(rows.first()).toHaveAccessibleName(/Who do you want in the room\?/);
		await expect.element(rows.last()).toHaveAttribute('href', '/questions/c');
	});

	it('says the list is empty', async () => {
		await setup({ list: [] });

		await expect.element(page.getByText('No questions yet.')).toBeVisible();
	});

	it('opens nothing for a reader who may not change the list', async () => {
		await setup({ isReadOnly: true });

		await expect.element(page.getByText('Long answer')).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 3, name: 'After the birth' })).toBeVisible();
		expect(page.getByRole('link').elements()).toHaveLength(0);
	});
});
