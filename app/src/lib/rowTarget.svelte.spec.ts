import { page } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowTarget } from './rowTarget.js';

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

function setupTarget() {
	return mountRow(rowTarget);
}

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
