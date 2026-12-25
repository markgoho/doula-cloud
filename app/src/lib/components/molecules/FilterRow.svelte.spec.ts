import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { componentOf } from '#testing/componentOf.js';
import type { OnChangeApply } from '#lib/changeApply.js';
import FilterRow from './FilterRow.svelte';
import type { Properties } from './FilterRow.types.js';
import '#lib/styles/app.css';

const pills = createRawSnippet(() => ({
	render: () =>
		'<span><a href="/x?needs=true">Needs you</a><select aria-label="Doula" name="doula"><option value="">Any Doula</option><option value="a">Ana</option><option value="b">Bea</option></select></span>'
}));

const searchBox = createRawSnippet(() => ({
	render: () => '<input type="search" aria-label="Find a Client">'
}));

const foldContent = createRawSnippet(() => ({
	render: () => '<label><input type="checkbox" name="mine" value="true">Mine</label>'
}));

const typedField = createRawSnippet(() => ({
	render: () => '<label>From <input name="from" value="2026-12-16"></label>'
}));

interface SetupOptions {
	onChangeApply?: (how: { replace: boolean; changed: readonly string[] }) => boolean | void;
	hasMore?: boolean;
	hasTyped?: boolean;
	hasSearch?: boolean;
	moreCount?: number;
	isForcedOpen?: boolean;
	clearHref?: string;
	status?: string;
}

async function setup({ onChangeApply, hasMore = true, hasTyped = false, hasSearch = false, moreCount, isForcedOpen, clearHref, status }: SetupOptions = {}) {
	const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
	const screen = await render(componentOf<Properties, { focusStatus: () => void }>(FilterRow), {
		action: '/x',
		label: 'Which Clients',
		onSubmit,
		onChangeApply,
		children: pills,
		more: hasMore ? foldContent : undefined,
		typed: hasTyped ? typedField : undefined,
		search: hasSearch ? searchBox : undefined,
		moreCount,
		isForcedOpen,
		clearHref,
		status
	});
	return { onSubmit, screen };
}

afterEach(() => {
	vi.useRealTimers();
});

describe('FilterRow', () => {
	it('names its pills as a group and keeps them in one row with the fold', async () => {
		await setup();
		await expect.element(page.getByRole('group', { name: 'Which Clients' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Needs you' })).toBeVisible();
		await expect.element(page.getByText('More filters')).toBeVisible();
	});

	it('counts the filters on in the fold and opens it', async () => {
		await setup({ moreCount: 2 });
		await expect.element(page.getByText('More filters (2)')).toBeVisible();
		await expect.element(page.getByLabelText('Mine')).toBeVisible();
	});

	it('keeps the fold closed until it is opened', async () => {
		await setup();
		await expect.element(page.getByLabelText('Mine')).not.toBeVisible();
		await page.getByText('More filters').click();
		await expect.element(page.getByLabelText('Mine')).toBeVisible();
	});

	it('keeps the control where it was pressed when the fold opens', async () => {
		await setup();
		const control = page.getByText('More filters');
		const before = control.element().getBoundingClientRect();
		await control.click();
		await expect.element(page.getByLabelText('Mine')).toBeVisible();
		const after = control.element().getBoundingClientRect();
		expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: before.y });
		expect(page.getByLabelText('Mine').element().getBoundingClientRect().y).toBeGreaterThan(after.bottom);
	});

	it('opens the fold while a refusal must be seen', async () => {
		await setup({ isForcedOpen: true });
		await expect.element(page.getByLabelText('Mine')).toBeVisible();
	});

	it('draws no fold when it holds nothing', async () => {
		await setup({ hasMore: false });
		await expect.element(page.getByText('More filters')).not.toBeInTheDocument();
	});

	it('has one Apply, in the fold, and sends the form through onSubmit', async () => {
		const { onSubmit } = await setup({ moreCount: 1 });
		await page.getByRole('button', { name: 'Apply' }).click();
		expect(onSubmit).toHaveBeenCalledOnce();
	});

	it('has one Apply under the row for typed fields', async () => {
		await setup({ hasTyped: true });
		await expect.element(page.getByLabelText('From')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Apply' })).toBeVisible();
	});

	it('says Clear filters beside Apply only while a filter is on', async () => {
		await setup({ moreCount: 1, clearHref: '/x' });
		await expect.element(page.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', '/x');
	});

	it('draws a search box first, where the route gives one', async () => {
		await setup({ hasSearch: true });
		await expect.element(page.getByRole('searchbox', { name: 'Find a Client' })).toBeVisible();
	});

	it('applies when a select changes, once it settles', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup({ onChangeApply });
		await page.getByRole('combobox', { name: 'Doula' }).selectOptions('a');
		await vi.waitFor(() => expect(onChangeApply).toHaveBeenCalledWith({ replace: false, changed: ['doula'] }));
	});

	it('says its result as a live status line, and can be hidden from sight', async () => {
		await setup({ status: 'Dec 16 to Jan 14' });
		await expect.element(page.getByRole('status')).toHaveTextContent('Dec 16 to Jan 14');
	});

	it('draws no status line when it has no result to say', async () => {
		await setup();
		await expect.element(page.getByRole('status')).not.toBeInTheDocument();
	});

	it('moves focus to the status line on focusStatus', async () => {
		const { screen } = await setup({ status: 'Dec 16 to Jan 14' });
		screen.component.focusStatus();
		await expect.element(page.getByRole('status')).toHaveFocus();
	});

	it('stops a pending change when it is taken away', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		const { screen } = await setup({ onChangeApply });
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		await page.getByRole('combobox', { name: 'Doula' }).selectOptions('a');
		await screen.unmount();
		await vi.advanceTimersByTimeAsync(400);
		expect(onChangeApply).not.toHaveBeenCalled();
	});

	it('applies a Doula chosen by stepping with the keys once the key is up', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup({ onChangeApply });
		const doula = page.getByRole('combobox', { name: 'Doula' });

		doula.element().focus();
		await userEvent.keyboard('{ArrowDown}');
		await userEvent.keyboard('{Enter}');

		await vi.waitFor(() => expect(onChangeApply).toHaveBeenCalled());
	});

	it('adds a history entry again after Back or Forward', async () => {
		const onChangeApply = vi.fn<OnChangeApply>();
		await setup({ onChangeApply });
		const doula = page.getByRole('combobox', { name: 'Doula' });

		await doula.selectOptions('a');
		await vi.waitFor(() => expect(onChangeApply).toHaveBeenCalledTimes(1));
		dispatchEvent(new PopStateEvent('popstate'));
		await doula.selectOptions('b');
		await vi.waitFor(() => expect(onChangeApply).toHaveBeenCalledTimes(2));

		expect(onChangeApply.mock.calls.map(([how]) => how.replace)).toEqual([false, false]);
	});
});

const which = createRawSnippet(() => ({
	render: () => '<a href="/x?care=past" role="checkbox" aria-checked="false">Past</a>'
}));

const switches = createRawSnippet(() => ({
	render: () => '<span><a href="/x?owes=true" role="button" aria-pressed="false">Owes money</a><select aria-label="Due" name="due"><option value="">Due any time</option></select></span>'
}));

const narrowRow = (narrowCount: number) => ({ action: '/x', label: 'Which Clients', children: which, narrow: switches, narrowCount });

describe('FilterRow with boxes and narrowing (#3613, #4789)', () => {
	it('names the boxes and draws the narrowing in the row from 43rem, with no summary', async () => {
		await page.viewport(1000, 800);
		await render(FilterRow, narrowRow(0));

		await expect.element(page.getByRole('group', { name: 'Which Clients' }).getByRole('checkbox', { name: 'Past' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Owes money' })).toBeVisible();
		await expect.element(page.getByText('Filters')).not.toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
	});

	it('folds the narrowing behind "Filters" under 43rem, and says how many are on', async () => {
		await page.viewport(390, 800);
		await render(FilterRow, narrowRow(2));

		await expect.element(page.getByText('Filters (2)')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Owes money' })).toBeVisible();
	});

	it('keeps the summary the same size whether a filter is on or not', async () => {
		await page.viewport(390, 800);
		const screen = await render(FilterRow, narrowRow(0));
		const summary = screen.container.querySelector('summary')!;
		const off = summary.getBoundingClientRect().width;
		await screen.rerender(narrowRow(3));

		expect(summary.getBoundingClientRect().width).toBe(off);
	});

	it('keeps the summary where it is when it is pressed, and opens the items on the line below it', async () => {
		await page.viewport(390, 800);
		await render(FilterRow, narrowRow(0));
		const summary = page.getByText('Filters', { exact: true });
		const closed = summary.element().getBoundingClientRect();

		await summary.click();

		const open = summary.element().getBoundingClientRect();
		expect([open.x, open.y]).toEqual([closed.x, closed.y]);
		expect(page.getByRole('button', { name: 'Owes money' }).element().getBoundingClientRect().top).toBeGreaterThan(open.bottom - 1);
	});

	it('draws one narrowing control in the row, with no "Filters" button, at every width', async () => {
		await page.viewport(320, 800);
		await render(componentOf<Properties, { focusStatus: () => void }>(FilterRow), { action: '/x', label: 'Which Visits', narrow: switches, narrowControls: 1 });

		await expect.element(page.getByText('Filters')).not.toBeInTheDocument();
		await expect.element(page.getByRole('combobox', { name: 'Due' })).toBeVisible();
		expect(page.getByRole('button', { name: 'Owes money' }).element().getBoundingClientRect().left).toBeLessThan(40);
	});
});
