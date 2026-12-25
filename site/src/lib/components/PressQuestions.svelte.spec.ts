import { page as testPage } from 'vitest/browser';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PressQuestions from './PressQuestions.svelte';

const questions = [{ name: 'twins', page: '/pricing', question: 'Do twins cost more?' }];

function isLeftToTheBrowser(options: MouseEventInit): boolean {
	let isLeft = false;
	// Last to hear it, after the page's own handler. The test page can't be
	// navigated away, so the browser's part ends here.
	addEventListener('click', (event) => {
		isLeft = !event.defaultPrevented;
		event.preventDefault();
	}, { once: true });
	testPage.getByRole('link').element().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...options }));
	return isLeft;
}

it('is a link to /ask that carries the name and not the words', async () => {
	await render(PressQuestions, { questions });
	await expect.element(testPage.getByRole('link', { name: 'Do twins cost more?' })).toHaveAttribute('href', '/ask#twins');
	expect(isLeftToTheBrowser({})).toBe(true);
});

it('hands a plain press over, and leaves one for a new tab to the browser', async () => {
	const onPress = vi.fn();
	await render(PressQuestions, { questions, onPress });
	expect(isLeftToTheBrowser({ ctrlKey: true })).toBe(true);
	expect(isLeftToTheBrowser({ metaKey: true })).toBe(true);
	expect(isLeftToTheBrowser({ shiftKey: true })).toBe(true);
	expect(onPress).not.toHaveBeenCalled();
	expect(isLeftToTheBrowser({})).toBe(false);
	expect(onPress).toHaveBeenCalledExactlyOnceWith(questions[0]);
});
