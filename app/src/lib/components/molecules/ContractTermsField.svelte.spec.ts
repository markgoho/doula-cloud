import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ContractTermsField from './ContractTermsField.svelte';

async function setup(start: string) {
	const heard = vi.fn();
	const screen = await render(ContractTermsField, { id: 'terms', label: 'Paying terms', value: start, onInput });
	let value = start;
	function onInput(next: string) {
		value = next;
		void screen.rerender({ value: next });
	}
	await screen.rerender({ onInput });
	const field = page.getByRole('textbox', { name: 'Paying terms' });
	const element = field.element() as HTMLElement;
	element.parentElement!.addEventListener('input', heard);
	return { field, element, heard, value: () => value };
}

type Field = Awaited<ReturnType<typeof setup>>;

/*
 * Selects from the first `from` in the drawn words to the end of `to`.
 */
function select({ element }: Field, from: string, to = from) {
	element.focus();
	const texts = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
	const start = texts.find((node) => node.nodeValue!.includes(from))!;
	const end = texts.find((node) => node.nodeValue!.includes(to))!;
	getSelection()!.setBaseAndExtent(start, start.nodeValue!.indexOf(from), end, end.nodeValue!.indexOf(to) + to.length);
}

function caretAfter(field: Field, text: string) {
	select(field, text);
	getSelection()!.collapseToEnd();
}

const pills = ({ element }: Field) => [...element.querySelectorAll<HTMLElement>('.detail')];
const add = (name: string) => page.getByRole('button', { name, exact: true });
const option = (name: string) => page.getByRole('option', { name });

async function offeredPrice() {
	const field = await setup('');
	await field.field.click();
	await userEvent.keyboard('pric');
	await expect.element(option('Price')).toBeVisible();
	return field;
}

describe('ContractTermsField: details', () => {
	it('draws a detail as its name and never its token', async () => {
		const field = await setup('Paid by {{client_name}}.');

		await expect.element(field.field).toHaveTextContent(/^Paid by \u{200B}Client name\u{200B}\.$/u);
		expect(field.element.textContent).not.toContain('{{');
	});

	it('is described by its error', async () => {
		await render(ContractTermsField, { id: 'refused', label: 'Refused', value: '', onInput: vi.fn(), invalid: true, describedBy: 'why' });

		const field = page.getByRole('textbox', { name: 'Refused' });
		await expect.element(field).toHaveAttribute('aria-invalid', 'true');
		await expect.element(field).toHaveAttribute('aria-describedby', 'why');
	});

	it('adds a pressed detail at the end, spaced, before the field has been in', async () => {
		const field = await setup('Paid by');

		await add('Client name').click();

		await expect.poll(field.value).toBe('Paid by {{client_name}}');
		await expect.element(page.getByText('Client name added')).toBeInTheDocument();
		expect(field.heard).toHaveBeenCalled();
	});

	it('puts a pressed detail in place of the words selected', async () => {
		const field = await setup('Paid by NAME today');
		select(field, 'NAME');

		await add('Client name').click();

		await expect.poll(field.value).toBe('Paid by {{client_name}} today');
	});

	it('spaces a detail from the word it lands against, and types on after it', async () => {
		const field = await setup('Paidtoday');
		caretAfter(field, 'Paid');

		await add('Price').click();
		await expect.poll(field.value).toBe('Paid {{price}} today');
		await userEvent.keyboard('!');

		await expect.poll(field.value).toBe('Paid {{price}}! today');
	});
});

describe('ContractTermsField: offered while typing', () => {
	it('offers a detail for the word being typed, and takes it with the arrows and Enter', async () => {
		const field = await setup('Made by ');
		caretAfter(field, 'Made by ');

		await userEvent.keyboard('clie');
		await expect.element(option('Client name')).toBeVisible();
		await userEvent.keyboard('{ArrowDown}{Enter}');

		await expect.poll(field.value).toBe('Made by {{client_name}}');
		expect(page.getByRole('listbox').query()).toBeNull();
	});

	it('offers every detail after a slash, first one ready, and takes a press', async () => {
		const field = await setup('');
		await field.field.click();

		await userEvent.keyboard('/');
		await expect.element(option('Practice name')).toHaveAttribute('aria-selected', 'true');
		await userEvent.keyboard('{ArrowDown}{ArrowUp}{ArrowUp}{ArrowDown}');
		await expect.element(option('Practice name')).toHaveAttribute('aria-selected', 'true');
		await option('Price').click();

		await expect.poll(field.value).toBe('{{price}}');
	});

	it('goes away when the caret moves off the word', async () => {
		await offeredPrice();
		await userEvent.keyboard('{ArrowLeft}');

		await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
	});

	it('goes away on Escape, on a word that is no detail, and leaves Enter alone', async () => {
		const field = await offeredPrice();
		await userEvent.keyboard('{Escape}');
		expect(page.getByRole('listbox').query()).toBeNull();
		await userEvent.keyboard('e');
		await expect.element(option('Price')).toBeVisible();
		await userEvent.keyboard('{Enter}');
		await expect.poll(field.value).toBe('price\n\n');
		await userEvent.keyboard('zebra');

		await expect.poll(field.value).toBe('price\n\nzebra');
		expect(page.getByRole('listbox').query()).toBeNull();
	});
});

describe('ContractTermsField: paragraphs and bullets', () => {
	it('starts a paragraph on Enter and joins it again on Backspace', async () => {
		const field = await setup('One.');
		caretAfter(field, 'One.');

		await userEvent.keyboard('{Enter}');
		await expect.poll(field.value).toBe('One.\n\n');
		await userEvent.keyboard('{Backspace}');
		await expect.poll(field.value).toBe('One.');
		await userEvent.keyboard('{Backspace}');

		await expect.poll(field.value).toBe('One');
	});

	it('makes a list of a typed dash, and carries it on', async () => {
		const field = await setup('');
		await field.field.click();

		await userEvent.keyboard('- ');
		await expect.poll(field.value).toBe('• ');
		await userEvent.keyboard('One{Enter}');
		await expect.poll(field.value).toBe('• One\n• ');
		await userEvent.keyboard('Two');

		await expect.poll(field.value).toBe('• One\n• Two');
	});

	it('makes bullets of the lines selected, or of the last line', async () => {
		const field = await setup('One\n\nTwo');
		await page.getByRole('button', { name: 'Bullets' }).click();
		await expect.poll(field.value).toBe('One\n\n• Two');

		select(field, 'One');
		await page.getByRole('button', { name: 'Bullets' }).click();

		await expect.poll(field.value).toBe('• One\n\n• Two');
	});

	it('takes pasted text in place of the selection, with its bullets made ours', async () => {
		const field = await setup('Old words');
		select(field, 'Old');
		const clipboardData = new DataTransfer();
		clipboardData.setData('text/plain', '● New');

		field.element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));

		await expect.poll(field.value).toBe('• New words');
	});
});

describe('ContractTermsField: undo', () => {
	it('goes back and forward, and stops at each end', async () => {
		const field = await setup('One');
		caretAfter(field, 'One');
		await add('Price').click();
		await expect.poll(field.value).toBe('One {{price}}');

		await userEvent.keyboard('{Control>}z{/Control}');
		await expect.poll(field.value).toBe('One');
		await userEvent.keyboard('{Control>}z{/Control}');
		await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
		await expect.poll(field.value).toBe('One {{price}}');
		await userEvent.keyboard('{Control>}z{/Control}');
		await expect.poll(field.value).toBe('One');
		await userEvent.keyboard('{Control>}y{/Control}');

		await expect.poll(field.value).toBe('One {{price}}');
	});
});

const marked = () => [...(CSS.highlights.get('contract-blank') ?? [])].map(String);

describe('ContractTermsField: blanks', () => {
	it('marks each blank, and none once the field is gone', async () => {
		const screen = await render(ContractTermsField, { id: 'blank', label: 'Blank', value: '[days] for {{price}} ____', onInput: vi.fn() });

		expect(marked()).toEqual(['[days]', '____']);
		await screen.unmount();
		expect(marked()).toEqual([]);
	});
});

/*
 * Dispatched by hand: where a drag lands is a point, and the words are found
 * under it by the browser as they would be for a real one.
 */
function drag(target: Element, type: string, dataTransfer: DataTransfer, point?: { x: number; y: number }) {
	const event = new DragEvent(type, { dataTransfer, clientX: point?.x, clientY: point?.y, bubbles: true, cancelable: true });
	target.dispatchEvent(event);
	return event;
}

function pointIn({ element }: Field, text: string, isEnd = false) {
	const node = [...element.childNodes].find((each) => each.nodeValue?.includes(text))!;
	const range = new Range();
	range.setStart(node, node.nodeValue!.indexOf(text));
	range.setEnd(node, node.nodeValue!.indexOf(text) + text.length);
	const box = range.getBoundingClientRect();
	return { x: isEnd ? box.right - 1 : box.left + 1, y: box.top + box.height / 2 };
}

describe('ContractTermsField: typing it did not start', () => {
	it('leaves a key alone while a word is being composed', async () => {
		const field = await setup('Pay');
		caretAfter(field, 'Pay');

		field.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));

		expect(field.value()).toBe('Pay');
	});

	it('reads a line break the browser put in as one, and offers nothing for words since changed', async () => {
		const field = await setup('Pay');
		field.element.replaceChildren('Pay', document.createElement('br'), 'pric');
		getSelection()!.collapse(field.element.lastChild, 4);
		field.element.dispatchEvent(new InputEvent('input', { bubbles: true }));
		expect(field.value()).toBe('Pay\npric');

		field.element.replaceChildren('Pay');
		field.element.dispatchEvent(new InputEvent('input', { bubbles: true }));

		await expect.poll(field.value).toBe('Pay');
		await expect.element(option('Price')).not.toBeInTheDocument();
	});
});

describe('ContractTermsField: dragging', () => {
	it('drops a detail at the edge of the word under it', async () => {
		const field = await setup('Please pay tomorrow');
		const data = new DataTransfer();
		drag(add('Price').element(), 'dragstart', data);

		const over = drag(field.element, 'dragover', data, pointIn(field, 'omorrow'));
		expect(over.defaultPrevented).toBe(true);
		await expect.element(field.field).toHaveClass(/is-over/);
		drag(field.element, 'dragleave', data);
		await expect.element(field.field).not.toHaveClass(/is-over/);
		drag(field.element, 'drop', data, pointIn(field, 'omorrow'));

		await expect.poll(field.value).toBe('Please pay {{price}} tomorrow');
	});

	it('drops at the end of a word when that is nearer, and at the end when it misses the words', async () => {
		const field = await setup('Pay tomorrow');
		const data = new DataTransfer();
		drag(add('Price').element(), 'dragstart', data);
		drag(field.element, 'drop', data, pointIn(field, 'tomorrow', true));
		await expect.poll(field.value).toBe('Pay tomorrow {{price}}');

		drag(field.element, 'drop', data, { x: -10, y: -10 });

		await expect.poll(field.value).toBe('Pay tomorrow {{price}} {{price}}');

		drag(field.element, 'drop', data, pointIn(field, 'w'));

		await expect.poll(field.value).toBe('Pay tomorrow {{price}} {{price}} {{price}}');
	});

	it('moves a detail already in the words, either way, and leaves one gap behind', async () => {
		const field = await setup('Pay {{price}} to us');
		let data = new DataTransfer();
		drag(pills(field)[0]!, 'dragstart', data);
		drag(field.element, 'drop', data, pointIn(field, 'us', true));
		await expect.poll(field.value).toBe('Pay to us {{price}}');

		data = new DataTransfer();
		drag(pills(field)[0]!, 'dragstart', data);
		drag(field.element, 'drop', data, pointIn(field, 'Pay'));
		await expect.poll(field.value).toBe('{{price}} Pay to us ');

		data = new DataTransfer();
		drag(pills(field)[0]!, 'dragstart', data);
		drag(field.element, 'drop', data, pointIn(field, ' Pay'));
		drag(field.element, 'dragend', data);
		expect(field.value()).toBe('{{price}} Pay to us ');
	});

	it('takes nothing that is not a detail', async () => {
		const field = await setup('Pay {{plan_url}}');
		const other = new DataTransfer();
		other.setData('text/plain', 'x');
		expect(drag(field.element, 'dragstart', new DataTransfer()).dataTransfer!.types).toEqual([]);
		expect(drag(field.element, 'dragover', other).defaultPrevented).toBe(false);
		expect(drag(field.element, 'drop', other).defaultPrevented).toBe(false);
		const unknown = new DataTransfer();
		drag(pills(field)[0]!, 'dragstart', unknown);
		drag(field.element, 'drop', unknown);

		expect(field.value()).toBe('Pay {{plan_url}}');
	});
});
