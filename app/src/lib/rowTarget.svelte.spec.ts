import { page, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowPress, rowTarget } from './rowTarget.js';

// `.svelte.spec.ts` routes this to the real-Chromium `client` project: a
// selection, `closest` and a pointer drag are what the helper reads.
function mountRow(attach: (row: HTMLElement) => () => void) {
	const row = document.createElement('li');
	row.innerHTML = `<span id="words">Invoice INV-0001 for the first month</span> <a data-row-link href="#opened">Open</a> <button id="inside" type="button">Act</button> <span class="record-actions"><span id="wrapped">more</span></span>`;
	document.body.append(row);
	const detach = attach(row);
	const clicked = vi.fn((event: Event) => event.preventDefault());
	row.querySelector('[data-row-link]')!.addEventListener('click', clicked);
	return { row, detach, clicked, words: page.elementLocator(row.querySelector('#words')!) };
}

function selectWordsOf(row: HTMLElement) {
	const range = document.createRange();
	range.selectNodeContents(row.querySelector('#words')!);
	getSelection()!.removeAllRanges();
	getSelection()!.addRange(range);
}

afterEach(() => {
	getSelection()?.removeAllRanges();
	document.body.replaceChildren();
});

function setupPress() {
	const onPress = vi.fn();
	return { onPress, ...mountRow(rowPress(onPress)) };
}

function setupTarget() {
	return mountRow(rowTarget);
}

describe('rowPress', () => {
	it('calls onPress for a plain press on the row', async () => {
		const { onPress, words } = setupPress();
		await words.click();
		expect(onPress).toHaveBeenCalledOnce();
	});

	it('does not call onPress for a press on a control inside the row', async () => {
		const { onPress, row } = setupPress();
		await page.elementLocator(row.querySelector('#inside')!).click();
		await page.elementLocator(row.querySelector('#wrapped')!).click();
		expect(onPress).not.toHaveBeenCalled();
	});

	it('does not call onPress when the press ends a text selection', async () => {
		const { onPress, row, words } = setupPress();
		selectWordsOf(row);
		await words.click();
		expect(onPress).not.toHaveBeenCalled();
	});

	it('does not call onPress when the pointer is dragged across the row', async () => {
		const { onPress, row, words } = setupPress();
		await words.dropTo(page.elementLocator(row.querySelector('#inside')!));
		expect(onPress).not.toHaveBeenCalled();
	});

	it('calls onPress once for a double click, on its first press', async () => {
		const { onPress, words } = setupPress();
		await words.dblClick();
		expect(onPress).toHaveBeenCalledOnce();
	});

	it('does not call onPress with a modifier held', async () => {
		const { onPress, words } = setupPress();
		await userEvent.keyboard('{Shift>}');
		await words.click();
		await userEvent.keyboard('{/Shift}');
		expect(onPress).not.toHaveBeenCalled();
	});

	it('stops listening when the row is detached', async () => {
		const { onPress, detach, words } = setupPress();
		detach();
		await words.click();
		expect(onPress).not.toHaveBeenCalled();
	});
});

describe('rowTarget', () => {
	it('clicks the row link for a plain press and leaves a control alone', async () => {
		const { row, clicked, words } = setupTarget();
		await page.elementLocator(row.querySelector('#inside')!).click();
		expect(clicked).not.toHaveBeenCalled();
		await words.click();
		expect(clicked).toHaveBeenCalledOnce();
	});

	it('looks for a control only as far as the row, so a row inside an open disclosure still follows', async () => {
		const { row, clicked, words } = setupTarget();
		const disclosure = document.createElement('details');
		disclosure.open = true;
		row.replaceWith(disclosure);
		disclosure.append(row);
		await words.click();
		expect(clicked).toHaveBeenCalledOnce();
	});

	it('does not click the link when the press ends a text selection', async () => {
		const { row, clicked, words } = setupTarget();
		selectWordsOf(row);
		await words.click();
		expect(clicked).not.toHaveBeenCalled();
	});

	it('stops listening when detached', async () => {
		const { detach, clicked, words } = setupTarget();
		detach();
		await words.click();
		expect(clicked).not.toHaveBeenCalled();
	});
});
