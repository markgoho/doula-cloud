import { page as testPage } from 'vitest/browser';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PressQuestions from './PressQuestions.svelte';

it('is a link to /ask that carries the name and not the words', async () => {
	await render(PressQuestions, { questions: [{ name: 'twins', page: '/pricing', question: 'Do twins cost more?' }] });
	await expect.element(testPage.getByRole('link', { name: 'Do twins cost more?' })).toHaveAttribute('href', '/ask#twins');
});
