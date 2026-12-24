import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { OnChangeApply } from './changeApply.js';
import FilterRow from './components/molecules/FilterRow.svelte';
import { defined } from './defined.js';
import '#lib/styles/app.css';

const SETTLE = 250;
const afterSettle = () => vi.advanceTimersByTimeAsync(SETTLE + 150);

const controls = createRawSnippet(() => ({
	render: () =>
		'<span>' +
		'<label><input type="radio" name="show" value="all">All</label>' +
		'<label><input type="radio" name="show" value="unpaid">Unpaid</label>' +
		'<label><input type="radio" name="show" value="overdue">Overdue</label>' +
		'<label><input type="checkbox" name="mine" value="true">Mine</label>' +
		'<label>Doula <select name="doula"><option value="">Any</option><option value="a">Ana</option><option value="b">Bea</option></select></label>' +
		'</span>'
}));

const nameField = createRawSnippet(() => ({ render: () => '<label>Name <input type="text" name="name"></label>' }));

async function setup(onChangeApply?: OnChangeApply) {
	const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
	await render(FilterRow, { action: '/x', label: 'Which Clients', children: controls, typed: nameField, onChangeApply, onSubmit });
	// The settle runs on a clock the test moves, so a slow press cannot outlast it (#4472).
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	return { onSubmit };
}

describe('a row of filters that applies when a control changes', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('sends a ticked box once, after the settle, and names the field that changed', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);

		await page.getByLabelText('Mine').click();
		expect(onChangeApply).not.toHaveBeenCalled();
		await afterSettle();

		expect(onChangeApply).toHaveBeenCalledOnce();
		expect(onChangeApply).toHaveBeenCalledWith({ replace: false, changed: ['mine'] });
	});

	it('keeps focus on the box it applied', async () => {
		await setup(vi.fn<OnChangeApply>());

		await page.getByLabelText('Mine').click();
		await afterSettle();

		expect(document.activeElement).toBe(page.getByLabelText('Mine').element());
	});

	it('does not apply for a typed field, however it changes', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);

		await page.getByLabelText('Name').fill('Cam');
		await userEvent.keyboard('{Tab}');
		await afterSettle();

		expect(onChangeApply).not.toHaveBeenCalled();
	});

	it('does nothing when the route gives no onChangeApply', async () => {
		await setup();

		await page.getByLabelText('Mine').click();
		await page.getByLabelText('Doula').selectOptions('Ana');
		await afterSettle();

		await expect.element(page.getByLabelText('Mine')).toBeChecked();
	});

	it('sends one read for three arrow presses inside the settle', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);

		await page.getByLabelText('All').click();
		await afterSettle();
		onChangeApply.mockClear();
		for (let press = 0; press < 3; press += 1) {
			await userEvent.keyboard('{ArrowRight}');
			await vi.advanceTimersByTimeAsync(SETTLE - 50);
		}
		expect(onChangeApply).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(50);

		expect(onChangeApply).toHaveBeenCalledOnce();
		expect(defined(onChangeApply.mock.calls[0])[0].changed).toEqual(['show']);
		await expect.element(page.getByLabelText('All')).toBeChecked();
	});

	it('sends a pointer pick of a select after the settle', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);

		await page.getByLabelText('Doula').selectOptions('Ana');
		await afterSettle();

		expect(onChangeApply).toHaveBeenCalledWith({ replace: false, changed: ['doula'] });
	});

	it('holds a select the keyboard stepped until Enter, and sends once', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);
		(page.getByLabelText('Doula').element() as HTMLSelectElement).focus();

		await userEvent.keyboard('{ArrowDown}');
		await userEvent.keyboard('{ArrowDown}');
		await afterSettle();
		expect(onChangeApply).not.toHaveBeenCalled();
		await userEvent.keyboard('{Enter}');

		expect(onChangeApply).toHaveBeenCalledOnce();
		expect(onChangeApply).toHaveBeenCalledWith({ replace: false, changed: ['doula'] });
		await expect.element(page.getByLabelText('Doula')).toHaveValue('b');
	});

	it('sends a stepped select once focus leaves it', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);
		(page.getByLabelText('Doula').element() as HTMLSelectElement).focus();

		await userEvent.keyboard('{ArrowDown}');
		await afterSettle();
		expect(onChangeApply).not.toHaveBeenCalled();
		await userEvent.keyboard('{Tab}');
		await afterSettle();

		expect(onChangeApply).toHaveBeenCalledOnce();
	});

	it('does not treat Enter on a select nothing stepped as an apply, or a modified key as a step', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);
		(page.getByLabelText('Doula').element() as HTMLSelectElement).focus();

		await userEvent.keyboard('{Enter}');
		await userEvent.keyboard('{Control>}a{/Control}');
		await afterSettle();

		expect(onChangeApply).not.toHaveBeenCalled();
	});

	it('adds an entry for the first change after focus and replaces it for the changes that follow', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);

		await page.getByLabelText('Mine').click();
		await afterSettle();
		await page.getByLabelText('Mine').click();
		await afterSettle();
		await page.getByLabelText('Unpaid').click();
		await afterSettle();

		expect(onChangeApply.mock.calls.map(([how]) => how.replace)).toEqual([false, true, false]);
	});

	it('treats arrowing through a radio group as one control', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);

		await page.getByLabelText('Unpaid').click();
		await afterSettle();
		await userEvent.keyboard('{ArrowRight}');
		await afterSettle();

		expect(onChangeApply.mock.calls.map(([how]) => how.replace)).toEqual([false, true]);
	});

	it('adds an entry again after focus has left the bar, and after Back or Forward', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup(onChangeApply);

		await page.getByLabelText('Mine').click();
		await afterSettle();
		dispatchEvent(new PopStateEvent('popstate'));
		await page.getByLabelText('Mine').click();
		await afterSettle();
		(document.activeElement as HTMLElement).blur();
		await page.getByLabelText('Mine').click();
		await afterSettle();

		expect(onChangeApply.mock.calls.map(([how]) => how.replace)).toEqual([false, false, false]);
	});

	it('still adds the next change’s entry when the route sent nothing', async () => {
		const onChangeApply = vi.fn<OnChangeApply>(() => false);
		await setup(onChangeApply);

		await page.getByLabelText('Mine').click();
		await afterSettle();
		await page.getByLabelText('Mine').click();
		await afterSettle();

		expect(onChangeApply.mock.calls.map(([how]) => how.replace)).toEqual([false, false]);
	});

	it('lets Apply stand in for a change that has not settled, so one read is sent', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		const { onSubmit } = await setup(onChangeApply);

		await page.getByLabelText('Mine').click();
		await page.getByRole('button', { name: 'Apply' }).click();
		await vi.advanceTimersByTimeAsync(SETTLE * 2);

		expect(onSubmit).toHaveBeenCalledOnce();
		expect(onChangeApply).not.toHaveBeenCalled();
	});
});
