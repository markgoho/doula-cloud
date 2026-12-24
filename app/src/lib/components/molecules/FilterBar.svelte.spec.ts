import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-svelte';
import { componentOf } from '#testing/componentOf.js';
import type { OnChangeApply } from '#lib/changeApply.js';
import FilterBar from './FilterBar.svelte';
import type { Properties } from './FilterBar.types.js';
import { defined } from '#testing/defined.js';
// The skip link is hidden by the design tokens' spacing, so they must load.
import '#lib/styles/app.css';

// `createRawSnippet` renders one root element, so the field is one
// wrapper holding a label and its date control: what the bar needs from
// its children is only that they are named fields inside its form.
function fromField() {
	return createRawSnippet(() => ({
		render: () =>
			'<div><label for="from">From</label><input id="from" type="date" name="from" value="2026-10-26"></div>'
	}));
}

function switchRow() {
	return createRawSnippet(() => ({
		render: () => '<label><input type="checkbox" name="all" value="true">Also show everyone</label>'
	}));
}

// A switch the route does not draw right now, as the Clients list marks it.
function heldSwitch() {
	return createRawSnippet(() => ({
		render: () =>
			'<div data-holds-space aria-hidden="true" inert><label><input type="checkbox" name="held" value="true">Held switch</label></div>'
	}));
}

// The selected filters: one li each, which the bar lists above its result line.
function appliedTags() {
	return createRawSnippet(() => ({
		render: () => '<li><a href="/practices/practice-1/clients">Remove filter: Owes money</a></li>'
	}));
}

// The field a bar of switches keeps in view, beside the one it folds.
function nameField() {
	return createRawSnippet(() => ({
		render: () => '<div><label for="name">Name</label><input id="name" type="search" name="q"></div>'
	}));
}

// A box, three radios of one group and a select: the controls that apply when changed.
function changeControls() {
	return createRawSnippet(() => ({
		render: () =>
			'<div><label><input type="checkbox" name="mine" value="true">Mine</label>' +
			'<label><input type="radio" name="show" value="all" checked>All</label>' +
			'<label><input type="radio" name="show" value="unpaid">Unpaid</label>' +
			'<label><input type="radio" name="show" value="overdue">Overdue</label>' +
			'<label for="doula">Doula</label><select id="doula" name="doula"><option value="">Any</option><option value="a">Ana</option><option value="b">Bea</option></select></div>'
	}));
}

interface SetupOptions {
	onChangeApply?: (how: { replace: boolean; changed: readonly string[] }) => boolean | void;
	withChangeControls?: boolean;
	// A second field that folds, with `foldsFieldsOnly`; `withFields: false` for none in view.
	withFolded?: boolean;
	isBusy?: boolean;
	empty?: boolean;
	clearHref?: string;
	activeLabels?: string[];
	statusId?: string;
	withSwitches?: boolean;
	withHeldSwitch?: boolean;
	// One removable tag, as the Clients list draws its selected filters.
	withApplied?: boolean;
	appliedCount?: number;
	hasUntaggedFilter?: boolean;
	foldsFieldsOnly?: boolean;
	foldsSwitches?: boolean;
	isForcedOpen?: boolean;
	foldLabel?: string;
	novalidate?: boolean;
	withFields?: boolean;
	status?: string;
	statusRuler?: string;
	onSubmit?: (event: SubmitEvent) => void;
	// The window the bar is drawn in. The bar answers to its own container,
	// which here is the whole window: wide enough to show every control
	// unless a test asks for a phone's.
	width?: number;
	order?: { options: { value: string; label: string }[]; value: string; onChange?: (value: string) => void };
}

const ORDER = {
	options: [
		{ value: '', label: 'Soonest first' },
		{ value: 'latest', label: 'Latest first' }
	],
	value: ''
};

const WIDE = 1280;
const PHONE = 414;

// What the form's GET carries as `order` when Apply is pressed.
async function sentOrder(onSubmit: { mock: { calls: unknown[][] } }) {
	await page.getByRole('button', { name: 'Apply' }).click();
	const form = (defined(onSubmit.mock.calls[0])[0] as SubmitEvent).target as HTMLFormElement;
	return new FormData(form).get('order');
}

function switchesFor(options: SetupOptions) {
	if (options.withChangeControls) return changeControls();
	if (options.withSwitches) return switchRow();
	if (options.withHeldSwitch) return heldSwitch();
}

function childrenFor(options: SetupOptions) {
	if (options.withChangeControls) return nameField();
	if (options.withFields === false) return;
	return options.withFolded ? nameField() : fromField();
}

const applyBox = () => page.getByRole('button', { name: 'Apply' }).element().getBoundingClientRect();
const statusBox = () => page.getByRole('status').element().getBoundingClientRect();

async function setup({
	withFolded = false,
	isBusy = false,
	empty,
	clearHref,
	activeLabels,
	statusId,
	withSwitches = false,
	withHeldSwitch = false,
	withApplied = false,
	appliedCount,
	hasUntaggedFilter,
	foldsFieldsOnly = false,
	foldsSwitches = false,
	isForcedOpen = false,
	foldLabel,
	novalidate,
	withFields = true,
	status = 'Showing 2 scheduled visits.',
	statusRuler,
	onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault()),
	onChangeApply,
	withChangeControls = false,
	width = WIDE,
	order
}: SetupOptions = {}) {
	await page.viewport(width, 900);
	// The gap a list screen leaves above its bar, where the skip link sits.
	document.body.style.paddingBlockStart = 'var(--space-group)';
	const { component, rerender } = await render(componentOf<Properties, { focusStatus: () => void }>(FilterBar), {
		action: '/practices/practice-1/schedule',
		onSubmit,
		onChangeApply,
		legend: 'Narrow the schedule',
		status,
		statusRuler,
		empty,
		clearHref,
		activeLabels,
		statusId,
		switches: switchesFor({ withChangeControls, withSwitches, withHeldSwitch }),
		foldsFieldsOnly,
		foldsSwitches,
		isForcedOpen,
		foldLabel,
		novalidate,
		isBusy,
		applied: withApplied ? appliedTags() : undefined,
		appliedCount,
		hasUntaggedFilter,
		folded: withFolded ? fromField() : undefined,
		order,
		children: childrenFor({ withChangeControls, withFields, withFolded })
	});
	return { onSubmit, component, rerender };
}

function pills() {
	return createRawSnippet(() => ({
		render: () =>
			'<div><div class="inline-row" id="off"><input type="checkbox" name="a" id="a"><label for="a">Who owe money</label></div>' +
			'<div class="inline-row" id="on"><input type="checkbox" name="b" id="b" checked><label for="b">Mine</label></div></div>'
	}));
}

const style = (id: string) => getComputedStyle(document.querySelector<HTMLElement>(`#${id}`)!);

async function setupPills() {
	await page.viewport(WIDE, 800);
	await render(componentOf<Properties, { focusStatus: () => void }>(FilterBar), { action: '/list', legend: 'Narrow', status: 'Showing 2.', switches: pills() });
}

describe('FilterBar switches as pills (ADR-0077)', () => {
	it('draws each as a round pill with its box unseen but still the control', async () => {
		await setupPills();

		expect(style('off').borderTopLeftRadius).toBe('999px');
		await expect.element(page.getByRole('checkbox', { name: 'Who owe money' })).toBeInTheDocument();
		expect(getComputedStyle(page.getByRole('checkbox', { name: 'Who owe money' }).element()).opacity).toBe('0');
	});

	it('tints the one that is on in the accent, and not the other', async () => {
		await setupPills();

		expect(style('on').backgroundColor).not.toBe(style('off').backgroundColor);
		expect(style('on').fontWeight).not.toBe(style('off').fontWeight);
	});

	it('gives the pill the whole target, and toggles from a press on it', async () => {
		await setupPills();

		await page.getByRole('checkbox', { name: 'Who owe money' }).click({ force: true });

		await expect.element(page.getByRole('checkbox', { name: 'Who owe money' })).toBeChecked();
		expect(document.querySelector<HTMLElement>('#off')!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
	});
});

describe('FilterBar foldsSwitches', () => {
	const options = { order: ORDER, foldsFieldsOnly: true, foldsSwitches: true, withSwitches: true, withFolded: true };

	it('folds the switches with the fields at a phone width, leaving Apply and the result line in view', async () => {
		await setup({ ...options, foldLabel: 'Days and filters', width: PHONE });

		await expect.element(page.getByText('Days and filters')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Apply' })).toBeVisible();
		await expect.element(page.getByRole('status')).toBeVisible();
		await expect.element(page.getByLabelText('Also show everyone')).not.toBeVisible();
		await expect.element(page.getByLabelText('Name')).not.toBeVisible();

		await page.getByText('Days and filters').click();

		await expect.element(page.getByLabelText('Also show everyone')).toBeVisible();
		await expect.element(page.getByLabelText('Name')).toBeVisible();
	});

	it('draws the switches first inside the fold, then the children, then the folded fields, then Order', async () => {
		await setup({ ...options, foldLabel: 'Days and filters', width: PHONE });

		const order = ['Also show everyone', 'Name', 'From', 'Order'].map((label) => page.getByLabelText(label).element());
		for (const [index, element] of order.slice(1).entries())
			expect(defined(order[index]).compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(page.getByLabelText('Also show everyone').element().closest('details')).toBe(
			page.getByLabelText('Order').element().closest('details')
		);
	});

	it('still sends the switches from the form while the fold is closed', async () => {
		const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
		await setup({ ...options, width: PHONE, onSubmit });
		await page.getByRole('button', { name: 'Apply' }).click();

		const form = defined(onSubmit.mock.calls[0])[0].target as HTMLFormElement;
		expect(new FormData(form).get('order')).toBe('');
		expect(form.elements.namedItem('all')).not.toBeNull();
	});

	it('draws no summary and the switches on a row of their own, above the fields, in a wide bar', async () => {
		await setup({ ...options, foldLabel: 'Days and filters' });

		await expect.element(page.getByText('Days and filters')).not.toBeVisible();
		const switches = page.getByLabelText('Also show everyone').element().getBoundingClientRect();
		const name = page.getByLabelText('Name').element().getBoundingClientRect();
		expect(switches.bottom).toBeLessThanOrEqual(name.top);
		expect(page.getByLabelText('Also show everyone').element().closest('.switches')).not.toBeNull();
	});

	it('opens the fold while the route says so, so a refusal beside a folded field is in sight', async () => {
		await setup({ ...options, width: PHONE, isForcedOpen: true });

		await expect.element(page.getByLabelText('Name')).toBeVisible();
	});

	it('folds the switches alone under the label given, where nothing else folds', async () => {
		await setup({ foldsFieldsOnly: true, foldsSwitches: true, withSwitches: true, foldLabel: 'Days and order', width: PHONE });

		await expect.element(page.getByText('Days and order')).toBeVisible();
		await expect.element(page.getByLabelText('Also show everyone')).not.toBeVisible();
	});
});

describe('FilterBar order', () => {
	it('draws no Order select when the route gives no order', async () => {
		await setup();

		await expect.element(page.getByLabelText('Order')).not.toBeInTheDocument();
	});

	it('draws a labeled Order select holding the address order, submitted as the field order', async () => {
		const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
		await setup({ order: { ...ORDER, value: 'latest' }, onSubmit });

		const select = page.getByLabelText('Order');
		await expect.element(select).toHaveValue('latest');
		expect(await sentOrder(onSubmit)).toBe('latest');
	});

	it('reports a pick before Apply', async () => {
		const onChange = vi.fn();
		await setup({ order: { ...ORDER, onChange } });

		await page.getByLabelText('Order').selectOptions('Latest first');

		expect(onChange).toHaveBeenCalledWith('latest');
	});

	it('is the last field before Apply, in the tab order and on the page', async () => {
		await setup({ order: ORDER });

		const order = page.getByLabelText('Order').element();
		const from = page.getByLabelText('From').element();
		const apply = page.getByRole('button', { name: 'Apply' }).element();
		expect(from.compareDocumentPosition(order) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(order.compareDocumentPosition(apply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('folds with the folded fields at a phone width, behind one summary and one tab stop', async () => {
		await setup({ order: ORDER, foldsFieldsOnly: true, withFolded: true, width: PHONE });

		await expect.element(page.getByText('More filters and order')).toBeVisible();
		await expect.element(page.getByLabelText('Order')).not.toBeVisible();
		await expect.element(page.getByLabelText('From')).not.toBeVisible();

		await page.getByText('More filters and order').click();

		await expect.element(page.getByLabelText('Order')).toBeVisible();
		await expect.element(page.getByLabelText('From')).toBeVisible();
	});

	it('folds alone behind a summary reading "Order" where nothing else folds', async () => {
		await setup({ order: ORDER, foldsFieldsOnly: true, width: PHONE });

		await expect.element(page.getByText('Order', { exact: true }).first()).toBeVisible();
		await expect.element(page.getByLabelText('Order')).not.toBeVisible();
	});

	it('still sends the order from the form while the fold is closed', async () => {
		const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
		await setup({ order: { ...ORDER, value: 'latest' }, foldsFieldsOnly: true, withFolded: true, width: PHONE, onSubmit });

		await expect.element(page.getByLabelText('Order')).not.toBeVisible();
		expect(await sentOrder(onSubmit)).toBe('latest');
	});

	it('is as wide for every option, so a pick never moves Apply', async () => {
		await setup({ order: ORDER });
		const select = page.getByLabelText('Order');
		const widthOf = () => select.element().getBoundingClientRect().width;
		const apply = () => page.getByRole('button', { name: 'Apply' }).element().getBoundingClientRect().left;
		const [width, left] = [widthOf(), apply()];

		await select.selectOptions('Latest first');

		expect(widthOf()).toBe(width);
		expect(apply()).toBe(left);
	});

	it('follows the fields in the bar that folds whole too', async () => {
		await setup({ order: ORDER });

		await expect.element(page.getByLabelText('Order')).toBeVisible();
	});
});

describe('FilterBar', () => {
	it("leaves a field's own min and max to the browser's check", async () => {
		await setup();

		expect(page.getByRole('button', { name: 'Apply' }).element().closest('form')!.noValidate).toBe(false);
	});

	it('leaves the check to the route when it words its own', async () => {
		await setup({ novalidate: true });

		expect(page.getByRole('button', { name: 'Apply' }).element().closest('form')!.noValidate).toBe(true);
	});

	it('takes focus on its result line when the route asks, without joining the tab order', async () => {
		const { component } = await setup();
		const status = page.getByRole('status');

		await expect.element(status).toHaveAttribute('tabindex', '-1');
		await expect.element(status).not.toHaveFocus();
		component.focusStatus();

		await expect.element(status).toHaveFocus();
	});

	it('opens with a "Skip to results" stop that lands on the result line', async () => {
		await setup();

		await userEvent.keyboard('{Tab}');
		const skip = page.getByRole('link', { name: 'Skip to results' });
		await expect.element(skip).toHaveFocus();
		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByRole('status')).toHaveFocus();
	});

	it('draws the skip link only while it is focused', async () => {
		await setup();
		const skip = page.getByRole('link', { name: 'Skip to results' });

		// Hit-testing ignores a clipped-away element, so at rest the point
		// at the link's own center belongs to whatever is under it; once
		// focused, it is the link. A link moved above its bar instead was
		// left on screen over the page title (seen live on the Clients list).
		const isDrawn = () => {
			const box = skip.element().getBoundingClientRect();
			const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
			return hit !== null && skip.element().contains(hit);
		};
		expect(isDrawn()).toBe(false);
		await userEvent.keyboard('{Tab}');

		expect(isDrawn()).toBe(true);
	});

	it.each([1280, PHONE])('keeps the focused skip link clear of every control and label, at %ipx', async (width) => {
		await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true, width });
		const skip = page.getByRole('link', { name: 'Skip to results' });
		await userEvent.keyboard('{Tab}');
		await expect.element(skip).toHaveFocus();

		const box = skip.element().getBoundingClientRect();
		const others = [...document.querySelectorAll<HTMLElement>('input, label, button, select, summary, a, legend')].filter(
			(element) => element !== skip.element() && !element.closest('.visually-hidden') && element.getClientRects().length > 0
		);
		expect(others.length).toBeGreaterThan(3);
		for (const other of others) {
			const rect = other.getBoundingClientRect();
			const isOverlapping = rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top;
			expect(isOverlapping, `the skip link covers "${other.textContent.trim() || other.tagName}"`).toBe(false);
		}
	});

	it('names its result line with the id it is given, and one of its own otherwise', async () => {
		await setup({ statusId: 'result-line' });
		await expect.element(page.getByRole('status')).toHaveAttribute('id', 'result-line');
		await expect.element(page.getByRole('link', { name: 'Skip to results' })).toHaveAttribute('href', '#result-line');
	});

	it('groups its fields under the legend', async () => {
		await setup();

		const group = page.getByRole('group', { name: 'Narrow the schedule' });
		await expect.element(group).toBeVisible();
		await expect.element(group.getByLabelText('From')).toHaveValue('2026-10-26');
	});

	// The fields are named and the form is a GET to the list's own URL, so
	// it narrows the list with no script running at all.
	it('is a GET form to the list’s own address', async () => {
		await setup();

		const form = page.getByRole('group', { name: 'Narrow the schedule' }).element().closest('form');
		expect(form).toHaveAttribute('method', 'get');
		expect(form).toHaveAttribute('action', '/practices/practice-1/schedule');
	});

	it('hands the submit to the route when Apply is pressed', async () => {
		const { onSubmit } = await setup();

		await page.getByRole('button', { name: 'Apply' }).click();

		expect(onSubmit).toHaveBeenCalledOnce();
	});

	it('draws no "Clear filters" link without a clearHref', async () => {
		await setup();

		await expect.element(page.getByRole('link', { name: 'Clear filters' })).not.toBeInTheDocument();
	});

	it('puts "Clear filters" after Apply, so Apply sits where it does without the link', async () => {
		await setup({ clearHref: '/practices/practice-1/schedule' });

		const apply = page.getByRole('button', { name: 'Apply' });
		const clear = page.getByRole('link', { name: 'Clear filters' });
		await expect.element(clear).toHaveAttribute('href', '/practices/practice-1/schedule');
		expect(apply.element().compareDocumentPosition(clear.element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('gives switches a row above the fields', async () => {
		await setup({ withSwitches: true });

		const switchBox = page.getByRole('checkbox', { name: 'Also show everyone' });
		const field = page.getByLabelText('From');
		await expect.element(switchBox).toBeVisible();
		expect(switchBox.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(field.element().getBoundingClientRect().top);
	});

	it('says the result as its own status line', async () => {
		await setup();

		const status = page.getByRole('status');
		await expect.element(status).toBeVisible();
		await expect.element(status).toHaveTextContent('Showing 2 scheduled visits.');
	});

	// #2849: the focus ring Apply moves to it hugs the sentence, not the bar.
	it('draws its result line’s box, and so its focus ring, as wide as its sentence', async () => {
		await setup();

		const status = page.getByRole('status').element();
		const range = document.createRange();
		range.selectNodeContents(status);
		expect(Math.round(statusBox().width)).toBe(Math.round(range.getBoundingClientRect().width));
	});

	// The list's empty state says it on screen (#2015); the line stays in
	// the document as a live region, so a screen reader still hears what
	// the new range found.
	it('keeps the status line for a screen reader only when the list is empty', async () => {
		await setup({ empty: true });

		await expect.element(page.getByRole('status')).toHaveClass('visually-hidden');
	});
});

// GOV.UK/MOJ's filter on a small screen: the controls fold behind one
// control, and the result line stays where it is. The switch is the bar's
// own container (ADR-0024), so these draw the bar in a window the width of
// the container.
describe('FilterBar in a narrow column', () => {
	it('folds the controls behind a "Filters" summary, closed', async () => {
		await setup({ width: PHONE });

		await expect.element(page.getByText('Filters', { exact: true })).toBeVisible();
		await expect.element(page.getByLabelText('From')).not.toBeVisible();
	});

	it('keeps the result line visible while the controls are folded', async () => {
		await setup({ width: PHONE });

		await expect.element(page.getByRole('status')).toBeVisible();
	});

	it('shows the controls once the summary is pressed', async () => {
		await setup({ width: PHONE });

		await page.getByText('Filters', { exact: true }).click();

		await expect.element(page.getByLabelText('From')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Apply' })).toBeVisible();
	});

	it('counts the filters that are on, and stays closed until the person opens it', async () => {
		await setup({ width: PHONE, activeLabels: ['Only my Clients', 'Name "Cam"'] });

		await expect.element(page.getByText('Filters: 2 on')).toBeVisible();
		await expect.element(page.getByLabelText('From')).not.toBeVisible();
		await page.getByText('Filters: 2 on').click();
		await expect.element(page.getByLabelText('From')).toBeVisible();
	});

	it('names the one filter that is on', async () => {
		await setup({ width: PHONE, activeLabels: ['Only my Clients'] });

		await expect.element(page.getByText('Filters: Only my Clients')).toBeVisible();
	});

	it('keeps an opened summary open when the filters change', async () => {
		const { component } = await setup({ width: PHONE });
		await page.getByText('Filters', { exact: true }).click();
		await expect.element(page.getByLabelText('From')).toBeVisible();

		component.focusStatus();

		await expect.element(page.getByLabelText('From')).toBeVisible();
	});

	it('still submits a folded control with the form', async () => {
		const { onSubmit } = await setup({ width: PHONE });
		const form = page.getByRole('status').element().closest('form')!;

		const sent = new FormData(form).get('from');

		expect(sent).toBe('2026-10-26');
		expect(onSubmit).not.toHaveBeenCalled();
	});
});

describe('FilterBar in a wide column', () => {
	it('draws every control and no summary', async () => {
		await setup({ activeLabels: ['Only my Clients', 'Name "Cam"'] });

		await expect.element(page.getByLabelText('From')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Apply' })).toBeVisible();
		await expect.element(page.getByText('Filters: 2 on')).not.toBeVisible();
	});

	it('keeps the controls out of the accessibility tree when a narrow column folds them', async () => {
		await setup({ width: PHONE });

		await expect.element(page.getByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
	});
});

describe('FilterBar that folds only its fields', () => {
	it('keeps the switches, the main field, Apply and "Clear filters" in view in a narrow column, with only the folded field behind the summary', async () => {
		await setup({
			width: PHONE,
			withSwitches: true,
			foldsFieldsOnly: true,
			withFolded: true,
			clearHref: '/practices/practice-1/schedule'
		});

		await expect.element(page.getByLabelText('Also show everyone')).toBeVisible();
		await expect.element(page.getByLabelText('Name')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Apply' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Clear filters' })).toBeVisible();
		await expect.element(page.getByLabelText('From')).not.toBeVisible();
		await page.getByText('More filters', { exact: true }).click();
		await expect.element(page.getByLabelText('From')).toBeVisible();
	});

	it('holds Apply to the width of its words and puts "Clear filters" on its row, centered on it', async () => {
		await setup({
			width: PHONE,
			foldsFieldsOnly: true,
			withFolded: true,
			clearHref: '/practices/practice-1/schedule'
		});

		const apply = page.getByRole('button', { name: 'Apply' }).element().getBoundingClientRect();
		const clear = page.getByRole('link', { name: 'Clear filters' }).element().getBoundingClientRect();
		expect(apply.width).toBeLessThan(PHONE / 2);
		expect(Math.abs(apply.top + apply.height / 2 - (clear.top + clear.height / 2))).toBeLessThanOrEqual(1);
		expect(clear.left).toBeGreaterThan(apply.right);
	});

	it('shows Apply busy while a newer result is on its way', async () => {
		await setup({ foldsFieldsOnly: true, isBusy: true });

		await expect.element(page.getByRole('button', { name: 'Apply' })).toHaveAttribute('aria-busy', 'true');
	});

	it('names the fields that are on in its summary', async () => {
		await setup({ width: PHONE, foldsFieldsOnly: true, withFolded: true, activeLabels: ['Doula Kimiko'] });

		await expect.element(page.getByText('More filters: Doula Kimiko')).toBeVisible();
	});

	it('draws the fields beside Apply, with no summary, in a wide column', async () => {
		await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true });

		await expect.element(page.getByLabelText('From')).toBeVisible();
		await expect.element(page.getByLabelText('Name')).toBeVisible();
		await expect.element(page.getByText('More filters', { exact: true })).not.toBeVisible();
		const field = page.getByLabelText('From').element().getBoundingClientRect();
		const apply = page.getByRole('button', { name: 'Apply' }).element().getBoundingClientRect();
		expect(Math.abs(field.bottom - apply.bottom)).toBeLessThan(apply.height);
	});

	it('holds the controls apart from the result line by the group step', async () => {
		await setup();

		const status = page.getByRole('status').element();
		const fieldset = status.closest('form')!.querySelector('fieldset')!;
		// The controls and their result line are two groups (the fieldset and the
		// line have no accessible role that tells them apart from the form).
		expect(status.getBoundingClientRect().top - fieldset.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(28);
	});

	it('names the group for a screen reader and does not draw its legend, at any width', async () => {
		await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true });

		const group = page.getByRole('group', { name: 'Narrow the schedule' });
		await expect.element(group).toBeInTheDocument();
		const legend = group.element().querySelector('legend')!;
		// A legend is not a role an accessible query reaches: the fact is that it takes no room.
		expect(legend.getBoundingClientRect().height).toBeLessThanOrEqual(1);
	});

	it('puts the switches on a row above the fields and Apply, at every width', async () => {
		await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true, clearHref: '/practices/practice-1/schedule' });

		const apply = () => page.getByRole('button', { name: 'Apply' }).element().getBoundingClientRect();
		const switchBox = () => page.getByLabelText('Also show everyone').element().getBoundingClientRect();
		expect(switchBox().bottom).toBeLessThanOrEqual(apply().top);

		await page.viewport(PHONE, 900);
		expect(switchBox().bottom).toBeLessThanOrEqual(apply().top);
	});

	it('holds no box for "Clear filters" while no filter is on, and Apply does not move when the link comes', async () => {
		const { rerender } = await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true });
		const before = applyBox();

		await expect.element(page.getByRole('link', { name: 'Clear filters' })).not.toBeInTheDocument();
		// A held box is out of the accessibility tree, so no role query could see one: the fact is that none is drawn.
		expect(page.getByRole('button', { name: 'Apply' }).element().closest('form')!.querySelector('.clear')).toBeNull();

		await rerender({ clearHref: '/practices/practice-1/schedule' });
		await expect.element(page.getByRole('link', { name: 'Clear filters' })).toBeVisible();
		expect(applyBox().left).toBe(before.left);
		expect(applyBox().top).toBe(before.top);
	});

	it('holds the box of a switch the route marks `data-holds-space`, out of the tab order and the accessibility tree', async () => {
		await setup({ foldsFieldsOnly: true, withHeldSwitch: true });

		await expect.element(page.getByRole('checkbox', { name: 'Held switch' })).not.toBeInTheDocument();
		const held = document.querySelector<HTMLElement>('[data-holds-space]')!;
		expect(getComputedStyle(held).visibility).toBe('hidden');
		expect(held.getBoundingClientRect().width).toBeGreaterThan(60);
		expect(held.getBoundingClientRect().height).toBeGreaterThan(10);
	});

	it('puts the count on a row of its own under the controls, on the bar’s left edge, at every width', async () => {
		await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true });
		const form = page.getByRole('status').element().closest('form')!.getBoundingClientRect();
		const status = page.getByRole('status').element().getBoundingClientRect();
		const apply = page.getByRole('button', { name: 'Apply' }).element().getBoundingClientRect();
		expect(status.top).toBeGreaterThanOrEqual(apply.bottom);
		expect(status.left).toBe(form.left);

		await page.viewport(PHONE, 900);
		const narrow = page.getByRole('status').element().getBoundingClientRect();
		expect(narrow.top).toBeGreaterThanOrEqual(page.getByRole('button', { name: 'Apply' }).element().getBoundingClientRect().bottom);
		expect(narrow.left).toBe(page.getByRole('status').element().closest('form')!.getBoundingClientRect().left);
	});

	it('keeps Apply and the count in one place whatever the count says, wrapping a long one inside its own box', async () => {
		const { rerender } = await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true });
		const before = { apply: applyBox(), status: statusBox() };

		await rerender({
			status: 'Showing the first 30 Clients, including Clients with no care or request yet, soonest due first, then most recently ended, for Kimiko Nakashima.'
		});
		expect(applyBox().top).toBe(before.apply.top);
		expect(applyBox().left).toBe(before.apply.left);
		expect(statusBox().left).toBe(before.status.left);
		await rerender({ status: '' });
		expect(applyBox().top).toBe(before.apply.top);
	});

	it('reserves two lines for the count, or what the longest wording it is given takes at the bar’s width', async () => {
		const lineHeight = () => Number(getComputedStyle(page.getByRole('status').element()).lineHeight.replace('px', ''));
		// The line's row, and the row's box that holds it and the unseen ruler.
		const reserved = () => page.getByRole('status').element().parentElement!.getBoundingClientRect().height;
		const longest = 'Showing the first 25 of Kimiko Nakashima’s active Clients.';
		const { rerender } = await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true });
		expect(reserved()).toBeGreaterThan(lineHeight() * 1.5);

		await rerender({ statusRuler: longest });
		expect(reserved(), 'one line where the longest wording fits on one').toBeLessThan(lineHeight() * 1.5);
		await expect.element(page.getByText(longest)).not.toBeVisible();

		await rerender({ statusRuler: `${longest} ${longest} ${longest} ${longest}` });
		expect(reserved(), 'two lines where it does not').toBeGreaterThan(lineHeight() * 1.5);
	});

	it('holds a wording longer than a reading line on one line where the bar can, and reserves one line for it', async () => {
		const wording =
			'Showing the first 99 of Kimiko Nakashima’s active Clients who owe money and have no Contract, soonest due first, then most recently ended.';
		await setup({ foldsFieldsOnly: true, withSwitches: true, withFolded: true, width: 1920, status: wording, statusRuler: wording });
		const status = page.getByRole('status').element();
		const lineHeight = Number(getComputedStyle(status).lineHeight.replace('px', ''));

		expect(status.getBoundingClientRect().height, 'one line').toBeLessThan(lineHeight * 1.5);
		expect(status.parentElement!.getBoundingClientRect().height, 'one line reserved').toBeLessThan(lineHeight * 1.5);
	});

	it.each([WIDE, 320])('lists the applied filters after Apply, on its line and centered on it, at %ipx', async (width) => {
		await setup({ foldsFieldsOnly: true, withFields: false, withApplied: true, width });

		const tags = page.getByRole('list', { name: 'Applied filters' });
		await expect.element(tags.getByRole('link', { name: 'Remove filter: Owes money' })).toBeVisible();
		const tag = tags.getByRole('link').element().getBoundingClientRect();
		expect(tag.left).toBeGreaterThan(applyBox().right);
		expect(Math.abs((tag.top + tag.bottom) / 2 - (applyBox().top + applyBox().bottom) / 2)).toBeLessThanOrEqual(1);
	});

	it('puts "Clear filters" after the tags, where two or more are on', async () => {
		await setup({ foldsFieldsOnly: true, withApplied: true, appliedCount: 2, clearHref: '/practices/practice-1/schedule' });

		const tags = page.getByRole('list', { name: 'Applied filters' }).element().getBoundingClientRect();
		expect(page.getByRole('link', { name: 'Clear filters' }).element().getBoundingClientRect().left).toBeGreaterThan(tags.right);
	});

	it('draws no "Clear filters" beside exactly one tag, whose × does the same', async () => {
		await setup({ foldsFieldsOnly: true, withApplied: true, appliedCount: 1, clearHref: '/practices/practice-1/schedule' });

		await expect.element(page.getByRole('link', { name: 'Remove filter: Owes money' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Clear filters' })).not.toBeInTheDocument();
	});

	it('draws "Clear filters" beside exactly one tag while another filter draws none', async () => {
		await setup({ foldsFieldsOnly: true, withApplied: true, appliedCount: 1, hasUntaggedFilter: true, clearHref: '/practices/practice-1/schedule' });

		await expect.element(page.getByRole('link', { name: 'Clear filters' })).toBeVisible();
	});

	it('keeps "Clear filters" while a filter is on that draws no tag', async () => {
		await setup({ foldsFieldsOnly: true, clearHref: '/practices/practice-1/schedule' });

		await expect.element(page.getByRole('link', { name: 'Clear filters' })).toBeVisible();
	});

	it('draws no list of applied filters while none is given', async () => {
		await setup();

		await expect.element(page.getByRole('list', { name: 'Applied filters' })).not.toBeInTheDocument();
	});

	it.each([WIDE, 320])('holds no room for a tag, and applying one filter moves neither Apply nor the result line, at %ipx', async (width) => {
		const status = 'Showing the first 25 of 40 Invoices, earliest payment due first.';
		const bar = { foldsFieldsOnly: true, withFields: false, statusRuler: status, status, width };
		await setup(bar);
		const apply = applyBox();
		const line = statusBox();
		// Nothing but the related step between Apply and the line it reports.
		expect(line.top - apply.bottom).toBeLessThanOrEqual(12);

		cleanup();
		await setup({ ...bar, withApplied: true });

		await expect.element(page.getByRole('link', { name: 'Remove filter: Owes money' })).toBeVisible();
		expect(applyBox().top).toBe(apply.top);
		expect(statusBox().top).toBe(line.top);
	});

	it('draws no fold when the bar has no fields', async () => {
		await setup({ width: PHONE, foldsFieldsOnly: true, withFields: false });

		await expect.element(page.getByText('More filters', { exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Apply' })).toBeVisible();
	});
});

const SETTLE = 250;
const afterSettle = () => vi.advanceTimersByTimeAsync(SETTLE + 150);
// The settle runs on a clock the test moves, so a slow press cannot outlast it (#4472).
const holdSettle = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

async function setupChanging(onChangeApply = vi.fn<OnChangeApply>()) {
	const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
	await setup({ foldsFieldsOnly: true, withChangeControls: true, order: ORDER, onChangeApply, onSubmit });
	holdSettle();
	return { onChangeApply, onSubmit };
}

describe('FilterBar applying when a control changes', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('sends a ticked box once, after the settle, and names the field that changed', async () => {
		const { onChangeApply } = await setupChanging();

		await page.getByLabelText('Mine').click();
		expect(onChangeApply).not.toHaveBeenCalled();
		await afterSettle();

		expect(onChangeApply).toHaveBeenCalledOnce();
		expect(onChangeApply).toHaveBeenCalledWith({ replace: false, changed: ['mine'] });
	});

	it('keeps focus on the box it applied', async () => {
		await setupChanging();

		await page.getByLabelText('Mine').click();
		await afterSettle();

		expect(document.activeElement).toBe(page.getByLabelText('Mine').element());
	});

	it('does not apply for a typed field, however it changes', async () => {
		const { onChangeApply } = await setupChanging();

		await page.getByLabelText('Name').fill('Cam');
		await userEvent.keyboard('{Tab}');
		await afterSettle();

		expect(onChangeApply).not.toHaveBeenCalled();
	});

	it('does nothing when the route gives no onChangeApply', async () => {
		await setup({ foldsFieldsOnly: true, withChangeControls: true, order: ORDER });
		holdSettle();

		await page.getByLabelText('Mine').click();
		await page.getByLabelText('Doula').selectOptions('Ana');
		await afterSettle();

		await expect.element(page.getByLabelText('Mine')).toBeChecked();
	});

	it('sends one read for three arrow presses inside the settle', async () => {
		const { onChangeApply } = await setupChanging();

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
		const { onChangeApply } = await setupChanging();

		await page.getByLabelText('Doula').selectOptions('Ana');
		await afterSettle();

		expect(onChangeApply).toHaveBeenCalledWith({ replace: false, changed: ['doula'] });
	});

	it('sends the Order select the same way', async () => {
		const { onChangeApply } = await setupChanging();

		await page.getByLabelText('Order').selectOptions('Latest first');
		await afterSettle();

		expect(onChangeApply).toHaveBeenCalledWith({ replace: false, changed: ['order'] });
	});

	it('holds a select the keyboard stepped until Enter, and sends once', async () => {
		const { onChangeApply } = await setupChanging();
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
		const { onChangeApply } = await setupChanging();
		(page.getByLabelText('Doula').element() as HTMLSelectElement).focus();

		await userEvent.keyboard('{ArrowDown}');
		await afterSettle();
		expect(onChangeApply).not.toHaveBeenCalled();
		await userEvent.keyboard('{Tab}');
		await afterSettle();

		expect(onChangeApply).toHaveBeenCalledOnce();
	});

	it('does not treat Enter on a select nothing stepped as an apply, or a modified key as a step', async () => {
		const { onChangeApply } = await setupChanging();
		(page.getByLabelText('Doula').element() as HTMLSelectElement).focus();

		await userEvent.keyboard('{Enter}');
		await userEvent.keyboard('{Control>}a{/Control}');
		await afterSettle();

		expect(onChangeApply).not.toHaveBeenCalled();
	});

	it('adds an entry for the first change after focus and replaces it for the changes that follow', async () => {
		const { onChangeApply } = await setupChanging();

		await page.getByLabelText('Mine').click();
		await afterSettle();
		await page.getByLabelText('Mine').click();
		await afterSettle();
		await page.getByLabelText('Unpaid').click();
		await afterSettle();

		expect(onChangeApply.mock.calls.map(([how]) => how.replace)).toEqual([false, true, false]);
	});

	it('treats arrowing through a radio group as one control', async () => {
		const { onChangeApply } = await setupChanging();

		await page.getByLabelText('Unpaid').click();
		await afterSettle();
		await userEvent.keyboard('{ArrowRight}');
		await afterSettle();

		expect(onChangeApply.mock.calls.map(([how]) => how.replace)).toEqual([false, true]);
	});

	it('adds an entry again after focus has left the bar, and after Back or Forward', async () => {
		const { onChangeApply } = await setupChanging();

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
		const onChangeApply = vi.fn<NonNullable<SetupOptions['onChangeApply']>>(() => false);
		await setupChanging(onChangeApply);

		await page.getByLabelText('Mine').click();
		await afterSettle();
		await page.getByLabelText('Mine').click();
		await afterSettle();

		expect(onChangeApply.mock.calls.map(([how]) => how.replace)).toEqual([false, false]);
	});

	it('lets Apply stand in for a change that has not settled, so one read is sent', async () => {
		const { onChangeApply, onSubmit } = await setupChanging();

		await page.getByLabelText('Mine').click();
		await page.getByRole('button', { name: 'Apply' }).click();
		await vi.advanceTimersByTimeAsync(SETTLE * 2);

		expect(onSubmit).toHaveBeenCalledOnce();
		expect(onChangeApply).not.toHaveBeenCalled();
	});

	it('draws no ruler under an empty list, and the ruler under a list with rows', async () => {
		await setup({ foldsFieldsOnly: true, statusRuler: 'Showing the longest wording there is.', empty: true });
		expect(document.querySelectorAll('.ruler')).toHaveLength(0);
		cleanup();

		await setup({ foldsFieldsOnly: true, statusRuler: 'Showing the longest wording there is.' });
		expect(document.querySelectorAll('.ruler')).toHaveLength(1);
	});
});
