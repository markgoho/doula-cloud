import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { ListMovedOn, type ListedItem } from '#lib/visitList.js';
import '#lib/styles/app.css';
import VisitList from './VisitList.svelte';

if (!customElements.get('center-l')) registerLayoutPrimitives();

const item = (id: string, text: string, overrides: Partial<ListedItem> = {}): ListedItem => ({
	id,
	text,
	isDone: false,
	facts: ['Added by you'],
	canChange: true,
	canMarkDone: false,
	...overrides
});
const carSeat = item('1', 'Car seat');

type Act = () => Promise<void>;

async function setup({
	items = [carSeat],
	afterReread = items,
	canAdd = true,
	canChange = true,
	act = () => Promise.resolve()
}: { items?: ListedItem[]; afterReread?: ListedItem[]; canAdd?: boolean; canChange?: boolean; act?: Act } = {}) {
	const acts = { onAdd: vi.fn(act), onChange: vi.fn(act), onRemove: vi.fn(act), onMarkDone: vi.fn(act) };
	const properties = { items, level: 3 as const, canAdd, canChange, ...acts };
	const view = await render(VisitList, { ...properties, onMovedOn: () => Promise.resolve() });
	const onMovedOn = vi.fn(async () => {
		await view.rerender({ items: afterReread });
	});
	await view.rerender({ onMovedOn });
	return { ...acts, onMovedOn };
}

const movedOn = (message: string) => () => Promise.reject(new ListMovedOn(message));
const button = (name: string) => page.getByRole('button', { name, exact: true });
const group = () => page.getByRole('group', { name: 'To go over' });

describe('adding', () => {
	it('adds by keyboard and gives focus back to what opened the form', async () => {
		const { onAdd } = await setup({ items: [] });
		await button('Add to the list').click();
		await expect.element(page.getByLabelText('Add to the list')).toHaveFocus();
		await userEvent.keyboard('  Night feeds {Enter}');

		await expect.element(page.getByRole('status').getByText('Added')).toBeVisible();
		expect(onAdd).toHaveBeenCalledWith('Night feeds');
		await expect.element(button('Add to the list')).toHaveFocus();
	});

	it('refuses an empty item and one over 200 characters, and sends neither', async () => {
		const { onAdd } = await setup();
		await button('Add to the list').click();
		await button('Add').click();
		await expect.element(page.getByText('Enter an item')).toBeVisible();
		await page.getByLabelText('Add to the list').fill('é'.repeat(201));
		await button('Add').click();
		await expect.element(page.getByText('Use 200 characters or fewer')).toBeVisible();
		expect(onAdd).not.toHaveBeenCalled();
	});

	it('keeps what was typed when the save fails, and when no Visit is to come any more', async () => {
		const act = vi.fn<Act>().mockRejectedValueOnce(new Error('No signal')).mockRejectedValueOnce(new ListMovedOn('No visit is planned yet'));
		const { onMovedOn } = await setup({ act });
		await button('Add to the list').click();
		await page.getByLabelText('Add to the list').fill('Night feeds');
		await button('Add').click();
		await expect.element(page.getByRole('alert').getByText('No signal')).toBeVisible();
		await button('Add').click();
		await expect.element(page.getByText('No visit is planned yet')).toBeVisible();
		await expect.element(page.getByLabelText('Add to the list')).toHaveValue('Night feeds');
		expect(onMovedOn).toHaveBeenCalledOnce();
	});

	it('is not offered where the list takes none', async () => {
		await setup({ canAdd: false });
		await expect.element(page.getByText('Car seat')).toBeVisible();
		await expect.element(button('Add to the list')).not.toBeInTheDocument();
	});
});

async function changeTo(text: string) {
	await button('Change: Car seat').click();
	await page.getByLabelText('Change the item').fill(text);
	await button('Save').click();
}

describe('changing', () => {
	it('sends the new words with the ones they replace', async () => {
		const { onChange } = await setup();
		await changeTo('Car seat, back row');
		await expect.element(page.getByRole('status').getByText('Saved')).toBeVisible();
		expect(onChange).toHaveBeenCalledWith('1', { text: 'Car seat, back row', was: 'Car seat' });
	});

	it('shows no other wording for an item emptied by mistake', async () => {
		await setup();
		await changeTo('');
		await expect.element(page.getByText('Enter an item')).toBeVisible();
		await expect.element(page.getByText('Now: Car seat')).not.toBeInTheDocument();
	});

	it('cancels back to the control that opened it', async () => {
		await setup();
		await button('Change: Car seat').click();
		await button('Cancel').click();
		await expect.element(button('Change: Car seat')).toHaveFocus();
	});

	it('keeps both wordings when the item changed elsewhere, and saves over the newer one only when asked', async () => {
		const act = vi.fn<Act>().mockRejectedValueOnce(new ListMovedOn('That item changed since you opened it')).mockResolvedValue();
		const { onChange } = await setup({ act, afterReread: [item('1', 'Car seat and stroller')] });
		await changeTo('Car seat, back row');
		await expect.element(page.getByText('That item changed since you opened it')).toBeVisible();
		await expect.element(page.getByText('Now: Car seat and stroller')).toBeVisible();
		await expect.element(page.getByLabelText('Change the item')).toHaveValue('Car seat, back row');
		await button('Save').click();
		await expect.element(page.getByRole('status').getByText('Saved')).toBeVisible();
		expect(onChange).toHaveBeenLastCalledWith('1', { text: 'Car seat, back row', was: 'Car seat and stroller' });
	});

	it('closes the form and says why when the item is gone', async () => {
		await setup({ act: movedOn('That item was already removed'), afterReread: [] });
		await changeTo('Car seat, back row');
		await expect.element(page.getByRole('alert').getByText('That item was already removed')).toBeVisible();
		await expect.element(group()).toHaveFocus();
	});

	it('leaves removing alone once care has ended', async () => {
		await setup({ canChange: false });
		await expect.element(button('Remove: Car seat')).toBeVisible();
		await expect.element(button('Change: Car seat')).not.toBeInTheDocument();
	});
});

async function remove() {
	await button('Remove: Car seat').click();
	await button('Remove').click();
}

describe('removing and marking done', () => {
	it('asks before it removes, and gives focus back when kept', async () => {
		const { onRemove } = await setup();
		await button('Remove: Car seat').click();
		await expect.element(page.getByText('Remove this item?')).toBeVisible();
		await button('Cancel').click();
		await expect.element(button('Remove: Car seat')).toHaveFocus();
		expect(onRemove).not.toHaveBeenCalled();
	});

	it('removes an item and moves focus to the list', async () => {
		const { onRemove } = await setup();
		await remove();
		await expect.element(page.getByRole('status').getByText('Removed')).toBeVisible();
		expect(onRemove).toHaveBeenCalledWith('1');
		await expect.element(group()).toHaveFocus();
	});

	it('marks an item done, and offers nothing on one that is', async () => {
		const done = item('2', 'Night feeds', { isDone: true, canChange: false });
		const { onMarkDone } = await setup({ items: [item('1', 'Car seat', { canChange: false, canMarkDone: true }), done] });
		await expect.element(page.getByText('Done', { exact: true })).toBeVisible();
		await expect.element(button('Mark done: Night feeds')).not.toBeInTheDocument();
		await button('Mark done: Car seat').click();
		await expect.element(page.getByRole('status').getByText('Marked done')).toBeVisible();
		expect(onMarkDone).toHaveBeenCalledWith('1');
	});

	it('says why an act failed, and reads again only when the item moved on', async () => {
		const act = vi.fn<Act>().mockRejectedValueOnce(new Error('No signal')).mockRejectedValueOnce(new ListMovedOn('That item is already done'));
		const { onMovedOn } = await setup({ act });
		await remove();
		await expect.element(page.getByRole('alert').getByText('No signal')).toBeVisible();
		expect(onMovedOn).not.toHaveBeenCalled();
		await button('Remove').click();
		await expect.element(page.getByRole('alert').getByText('That item is already done')).toBeVisible();
		expect(onMovedOn).toHaveBeenCalledOnce();
	});
});
