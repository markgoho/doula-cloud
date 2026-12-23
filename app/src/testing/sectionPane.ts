import { createRawSnippet } from 'svelte';
import { expect } from 'vitest';
import { page } from 'vitest/browser';

/**
The screen's "could not load" snippet, as a section pane's spec stands it in: a Button that reads again.
*/
export const loadFailure = createRawSnippet((what: () => string, retry: () => () => void) => ({
	render: () => `<button type="button">Could not load ${what()}</button>`,
	setup: (node) => node.addEventListener('click', () => retry()())
}));

/**
What a section pane's spec may arrange: the section as it stands, and what the screen passes beside it.
*/
export interface PaneSetup<Properties extends { section: object }> {
	section?: Partial<Properties['section']>;
	properties?: Partial<Omit<Properties, 'section'>>;
}

/**
What either plan's pane says when a save was refused over a colleague's answer, with each answer now saved.
*/
export async function expectRefusedOver(...saved: string[]) {
	await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
	await expect.element(page.getByText('Nothing was saved. Save again to replace the saved answers with yours.')).toBeVisible();
	for (const answer of saved) await expect.element(page.getByText(`Saved now: ${answer}`)).toBeVisible();
}

/**
Takes the saved answer for one question, which puts it in the field and focuses it.
*/
export async function expectSavedAnswerTaken(question: string, saved: string) {
	await page.getByRole('button', { name: `Use the saved answer: ${question}`, exact: true }).click();
	const field = page.getByLabelText(question, { exact: true });
	await expect.element(field).toHaveValue(saved);
	await expect.element(field).toHaveFocus();
}
