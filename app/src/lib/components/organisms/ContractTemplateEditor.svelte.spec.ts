import { tick } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { readTerms, termsProblems, writeTerms, type Terms } from '#lib/contractProse.js';
import { topicsFor, type CareSold } from '#lib/contractTopics.js';
import ContractTemplateEditor from './ContractTemplateEditor.svelte';

const PROSE = 'Between us.\n\n## Paying\n\nThe price is {{price}}.\n\n## Canceling\n\nTell us [days] days ahead.\n\n## Photos\n\nWe ask first.';

async function setup(prose = PROSE, sold?: CareSold) {
	let terms = $state(readTerms(prose));
	const heard = vi.fn();
	const properties = {
		sold,
		get terms() {
			return terms;
		},
		set terms(next: Terms) {
			terms = next;
		}
	};
	const screen = await render(ContractTemplateEditor, properties);
	screen.container.addEventListener('input', heard);
	const save = () => screen.rerender({ problems: termsProblems(terms) });
	return { heard, save, prose: () => writeTerms(terms), titles: () => terms.sections.map(({ title }) => title) };
}

const button = (name: string | RegExp) => page.getByRole('button', { name });
const handle = (title: string) => button(new RegExp(`^Move ${title}, `));

describe('ContractTemplateEditor: reading the sections', () => {
	it('lists each section with its words, its details by name and its blanks counted', async () => {
		await setup(`${PROSE}\n\n## Refunds\n\n[x] and [y]`);

		await expect.element(button(/^Opening Between us\./)).toBeVisible();
		await expect.element(button(/^Paying The price is Price \./)).toBeVisible();
		await expect.element(button(/^Canceling .* 1 blank$/)).toBeVisible();
		await expect.element(button(/^Refunds .* 2 blanks$/)).toBeVisible();
	});
});

describe('ContractTemplateEditor: writing', () => {
	it('opens a section on its name, takes both changes, and goes back to its row', async () => {
		const { prose } = await setup();
		await button(/^Photos/).click();
		await expect.element(page.getByLabelText('Section name')).toHaveFocus();

		await page.getByLabelText('Section name').fill('Pictures');
		await page.getByRole('textbox', { name: 'Pictures terms' }).click();
		await userEvent.keyboard('{Control>}{End}{/Control} Always.');
		await button('Done with Pictures').click();

		await expect.element(button(/^Pictures We ask first\. Always\./)).toHaveFocus();
		expect(prose()).toContain('## Pictures\n\nWe ask first. Always.');
	});

	it('opens the opening, which has no name and does not move', async () => {
		const { prose } = await setup();
		await button(/^Opening/).click();
		await expect.element(page.getByRole('textbox', { name: 'Opening terms' })).toHaveFocus();

		await userEvent.keyboard('{Control>}{End}{/Control} Hello.');
		expect(page.getByLabelText('Section name').query()).toBeNull();
		await button('Done with Opening').click();

		await expect.element(button(/^Opening/)).toHaveFocus();
		expect(prose()).toMatch(/^Between us\. Hello\./);
	});
});

describe('ContractTemplateEditor: moving', () => {
	it('moves with the arrow keys, says where to, and stops at each end', async () => {
		const { titles, heard } = await setup();
		(handle('Paying').element() as HTMLElement).focus();

		await userEvent.keyboard('{ArrowUp}a{ArrowDown}');

		expect(titles()).toEqual(['Canceling', 'Paying', 'Photos']);
		await expect.element(handle('Paying')).toHaveFocus();
		await expect.element(page.getByText('Paying, 2 of 3', { exact: true })).toBeInTheDocument();
		expect(heard).toHaveBeenCalledOnce();
	});

	it('moves with the buttons of an open section', async () => {
		const { titles } = await setup();
		await button(/^Canceling/).click();

		await button('Move Canceling up').click();
		expect(titles()).toEqual(['Canceling', 'Paying', 'Photos']);
		await button('Move Canceling down').click();
		await button('Move Canceling down').click();

		expect(titles()).toEqual(['Paying', 'Photos', 'Canceling']);
	});

	it('follows the pointer that holds it, past the middle of a row, until it is let go', async () => {
		const { titles } = await setup();
		const grip = handle('Paying').element();
		// Where a row ends up, as the editor measures it, not where its slide has it.
		const row = (title: string) => {
			const item = handle(title).element().closest('li')!;
			const top = item.parentElement!.getBoundingClientRect().top + item.offsetTop;
			return { top, bottom: top + item.offsetHeight };
		};
		const to = (y: number) => dispatchEvent(new PointerEvent('pointermove', { clientY: y }));

		grip.dispatchEvent(new PointerEvent('pointerdown', { button: 2, bubbles: true }));
		to(row('Photos').bottom - 2);
		expect(titles()).toEqual(['Paying', 'Canceling', 'Photos']);

		grip.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }));
		to(row('Photos').bottom + 500);
		to(row('Canceling').top + 2);
		expect(titles()).toEqual(['Paying', 'Canceling', 'Photos']);
		to(row('Canceling').bottom - 2);
		expect(titles()).toEqual(['Canceling', 'Paying', 'Photos']);
		await tick();
		to(row('Canceling').top + 2);
		expect(titles()).toEqual(['Paying', 'Canceling', 'Photos']);
		await tick();
		dispatchEvent(new PointerEvent('pointerup'));
		to(row('Photos').bottom - 2);

		expect(titles()).toEqual(['Paying', 'Canceling', 'Photos']);
	});
});

describe('ContractTemplateEditor: adding and removing', () => {
	it('removes a section and puts it back where it was', async () => {
		const { titles } = await setup();
		await button(/^Canceling/).click();
		await button('Remove Canceling').click();

		expect(titles()).toEqual(['Paying', 'Photos']);
		await expect.element(page.getByRole('status')).toHaveTextContent('Canceling removed');
		await expect.element(button('Undo removing Canceling')).toHaveFocus();
		await button('Undo removing Canceling').click();

		expect(titles()).toEqual(['Paying', 'Canceling', 'Photos']);
		await expect.element(button(/^Canceling/)).toHaveFocus();
	});

	it('offers the topics the terms do not have, and adds the one picked', async () => {
		const { titles } = await setup();
		await button('Add a section').click();
		const topics = page.getByRole('group', { name: 'Section to add' });
		expect(topics.getByRole('button').elements()).toHaveLength(topicsFor('both').length - 3 + 1);

		await topics.getByRole('button', { name: /^Privacy/ }).click();

		expect(titles()).toEqual(['Paying', 'Canceling', 'Photos', 'Privacy']);
		await expect.element(page.getByLabelText('Section name')).toHaveFocus();
	});

	it('offers only what fits a Practice that sells postpartum care alone (#4625)', async () => {
		await setup(PROSE, 'postpartum');
		await button('Add a section').click();

		await expect.element(button(/^Shifts/)).toBeVisible();
		expect(button(/^On call/).query()).toBeNull();
		expect(button(/^Refunds/).query()).toBeNull();
	});

	it('adds above the signing', async () => {
		const { titles } = await setup('## Paying\n\nNow.\n\n## Signing\n\nWe agree.');
		await button('Add a section').click();
		await button(/^Photos/).click();

		expect(titles()).toEqual(['Paying', 'Photos', 'Signing']);
	});

	it('adds an empty one to write from nothing, or none', async () => {
		const { titles } = await setup();
		await button('Add a section').click();
		await page.getByRole('button', { name: 'Cancel', exact: true }).click();
		await button('Add a section').click();
		await button(/^Something else/).click();

		expect(titles()).toEqual(['Paying', 'Canceling', 'Photos', '']);
		await expect.element(page.getByRole('textbox', { name: 'Unnamed section terms' })).toBeVisible();
	});
});

describe('ContractTemplateEditor: a refused save', () => {
	it('opens each section with something to settle, and drops the error once it is', async () => {
		const { save } = await setup('Between [name].\n\n## Canceling\n\n[days]\n\n## Photos\n\nWe ask.');
		await save();

		await expect.element(page.getByText('Fill in [name]', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Fill in [days] under Canceling')).toBeVisible();
		await expect.element(button(/^Photos/)).toBeVisible();
		await page.getByRole('textbox', { name: 'Canceling terms' }).click();
		await userEvent.keyboard('{Control>}a{/Control}Two weeks');

		await expect.element(page.getByText('Fill in [days] under Canceling')).not.toBeInTheDocument();
		await button('Done with Canceling').click();
		await expect.element(button(/^Canceling Two weeks/)).toBeVisible();
	});
});
