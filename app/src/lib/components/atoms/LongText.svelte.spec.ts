import { page, userEvent } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LongText from './LongText.svelte';
import '#lib/styles/app.css';

const LONG = `${'We would be glad to take this one in the spring. '.repeat(9)}The last words.`;

async function setup({ text = LONG, width = 320 }: { text?: string; width?: number } = {}) {
	await page.viewport(width, 640);
	const { rerender } = await render(LongText, { text });
	return { rerender, words: page.getByText(text.slice(0, 20), { exact: false }) };
}

const nextFrame = () =>
	new Promise((resolve) => {
		requestAnimationFrame(resolve);
	});

const linesShown = (element: Element) => Math.round(element.clientHeight / Number(getComputedStyle(element).lineHeight.replace('px', '')));

const readMore = page.getByRole('button', { name: 'Read more' });
const showLess = page.getByRole('button', { name: 'Show less' });

describe('LongText.svelte', () => {
	it('shows the first lines, and all of it and back again by keyboard', async () => {
		const { words } = await setup();

		await expect.element(readMore).toHaveAttribute('aria-expanded', 'false');
		const closed = words.element().clientHeight;
		(readMore.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(showLess).toHaveFocus();
		expect(words.element().scrollHeight).toBeLessThanOrEqual(words.element().clientHeight);
		await userEvent.keyboard('{Enter}');
		await expect.element(readMore).toHaveFocus();
		expect(words.element().clientHeight).toBe(closed);
	});

	it('offers nothing to open where every line is shown', async () => {
		const { words } = await setup({ text: 'I am away that week' });

		await expect.element(words).toBeVisible();
		await nextFrame();
		await nextFrame();
		expect(readMore.elements()).toHaveLength(0);
	});

	it('answers its own width, not the length of the words', async () => {
		await setup({ text: 'We would be glad to take this one in the spring, or any birth after it. Ask us again when the days are set, and we will find a time that suits everyone. The number on the site is the best one to call.', width: 320 });
		await expect.element(readMore).toBeVisible();

		await page.viewport(1280, 640);
		await expect.element(readMore).not.toBeInTheDocument();
	});

	it('measures again when the words change', async () => {
		const { rerender } = await setup();
		await expect.element(readMore).toBeVisible();

		await rerender({ text: 'Short' });
		await expect.element(readMore).not.toBeInTheDocument();
	});

	it('draws typed markup, an emoji and right-to-left words as text', async () => {
		await setup({ text: '<script>alert(1)</script> 🌙 <b>bold</b>' });
		await expect.element(page.getByText('<script>alert(1)</script> 🌙 <b>bold</b>')).toBeVisible();
	});

	it('reads right-to-left words from the right', async () => {
		const { words } = await setup({ text: 'أنا بعيدة في ذلك الأسبوع' });
		expect(getComputedStyle(words.element()).direction).toBe('rtl');
	});

	it('ends the closed words on a line with words where a typed blank line falls fourth', async () => {
		const text = 'One\nTwo\nThree\n\nFive\n\nSeven';
		const { words } = await setup({ text, width: 1280 });
		await expect.element(readMore).toBeVisible();
		expect(linesShown(words.element())).toBe(3);

		await readMore.click();
		await expect.element(showLess).toBeVisible();
		expect(linesShown(words.element())).toBe(7);
		expect(words.element().textContent).toBe(text);
	});

	it('goes back past a run of blank lines to the last words', async () => {
		const { words } = await setup({ text: 'One\nTwo\n\n\n\nSix', width: 1280 });
		await expect.element(readMore).toBeVisible();
		expect(linesShown(words.element())).toBe(2);
	});

	it('keeps a blank line, and offers nothing, where the words fit', async () => {
		const { words } = await setup({ text: 'One\n\nThree\nFour', width: 1280 });
		await nextFrame();
		await nextFrame();
		expect(linesShown(words.element())).toBe(4);
		expect(readMore.elements()).toHaveLength(0);
	});

	it('says whose words the control opens', async () => {
		await page.viewport(320, 640);
		await render(LongText, { text: LONG, about: 'Quinn Bishop' });

		await page.getByRole('button', { name: 'Read more: Quinn Bishop' }).click();
		await expect.element(page.getByRole('button', { name: 'Show less: Quinn Bishop' })).toHaveFocus();
	});

	it('keeps the line breaks as typed', async () => {
		const { words, rerender } = await setup({ text: 'I am away that week. Ask me in May.', width: 1280 });
		const oneLine = words.element().clientHeight;

		await rerender({ text: 'I am away that week.\nAsk me in May.' });
		expect(words.element().clientHeight).toBeGreaterThan(1.5 * oneLine);
	});
});
