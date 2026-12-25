import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { cancelOnEscape } from './cancelOnEscape.js';
import StackedForm from './molecules/StackedForm.svelte';
import ConfirmDialog from './molecules/ConfirmDialog.svelte';
import Dialog from './molecules/Dialog.svelte';
import Drawer from './organisms/Drawer.svelte';

const field = createRawSnippet(() => ({ render: () => '<label>Reason <input></label>' }));

/*
 * A form in a panel, its Escape rule attached, with a Button beside it that
 * is in the panel and outside the form.
 */
const formBeside = createRawSnippet(() => ({
	render: () => '<div><button type="button">Outside the form</button><form><label>Reason <input></label></form></div>',
	setup: (element) => cancelOnEscape(() => {})(element.querySelector('form')!)
}));

const reason = () => page.getByLabelText('Reason');
const outsideTheForm = () => page.getByRole('button', { name: 'Outside the form' });

async function setupForm(onCancel?: () => void) {
	await render(StackedForm, { onSubmit: vi.fn(), onCancel, children: field });
	await reason().click();
}

describe('a StackedForm with a Cancel', () => {
	it('cancels on Escape until something is typed', async () => {
		const onCancel = vi.fn();
		await setupForm(onCancel);

		await userEvent.keyboard('{Escape}');
		expect(onCancel).toHaveBeenCalledOnce();

		await userEvent.keyboard('Away{Escape}{Escape}');
		expect(onCancel).toHaveBeenCalledOnce();
		await expect.element(reason()).toHaveValue('Away');
	});

	it('counts a half-typed date as an answer', async () => {
		const onCancel = vi.fn();
		const date = createRawSnippet(() => ({ render: () => '<label>From <input type="date"></label>' }));
		await render(StackedForm, { onSubmit: vi.fn(), onCancel, children: date });
		(page.getByLabelText('From').element() as HTMLElement).focus();

		await userEvent.keyboard('01{Escape}');

		expect(onCancel).not.toHaveBeenCalled();
	});

	it('leaves Escape alone where it was given no onCancel', async () => {
		await setupForm();
		const heard = vi.fn((event: KeyboardEvent) => event.defaultPrevented);
		addEventListener('keydown', heard, { once: true });

		await userEvent.keyboard('{Escape}');

		expect(heard).toHaveReturnedWith(false);
	});
});

const openDrawer = () => render(Drawer, { open: true, heading: 'Add hours', children: formBeside });
const openDialog = () => render(Dialog, { open: true, label: 'Add hours', children: formBeside });

describe.each([
	['a Drawer over the whole screen', openDrawer, 320],
	['a Drawer over part of the screen', openDrawer, 900],
	['a Dialog', openDialog, 900]
] as const)('%s with a form in it', (_name, openPanel, width) => {
	async function setup() {
		await page.viewport(width, 700);
		await openPanel();
		await expect.element(page.getByRole('dialog')).toBeVisible();
	}

	it('closes on Escape while nothing is typed', async () => {
		await setup();
		await reason().click();

		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('stays open once something is typed, wherever in it focus is', async () => {
		await setup();
		await userEvent.fill(reason(), 'Away');
		await userEvent.keyboard('{Escape}{Escape}');
		await outsideTheForm().click();

		await userEvent.keyboard('{Escape}{Escape}');

		await expect.element(page.getByRole('dialog')).toBeVisible();
		await expect.element(reason()).toHaveValue('Away');
	});

	it('leaves Escape to a modal opened over it', async () => {
		await setup();
		await userEvent.fill(reason(), 'Away');
		const over = document.createElement('dialog');
		over.setAttribute('aria-label', 'Clear this?');
		document.body.append(over);
		over.showModal();

		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByRole('dialog', { name: 'Clear this?' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('dialog', { name: 'Add hours' })).toBeVisible();
		over.remove();
	});
});

const hide = (event: KeyboardEvent) => event.stopImmediatePropagation();

/*
 * A close request with no key the page can hear, as Android's back gesture is:
 * the browser still acts on the Escape, and no listener of ours does.
 */
async function requestClose() {
	addEventListener('keydown', hide, { capture: true });
	await userEvent.keyboard('{Escape}');
	removeEventListener('keydown', hide, { capture: true });
}

describe.each([
	['a Drawer over the whole screen', openDrawer, 320],
	['a Dialog', openDialog, 900]
] as const)('a close request on %s (#4566)', (_name, openPanel, width) => {
	async function setup() {
		await page.viewport(width, 700);
		await openPanel();
		await reason().click();
	}

	it('closes it while nothing is typed', async () => {
		await setup();

		await requestClose();

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('keeps it open once something is typed', async () => {
		await setup();
		await userEvent.keyboard('Away');

		await requestClose();

		await expect.element(page.getByRole('dialog')).toBeVisible();
		await expect.element(reason()).toHaveValue('Away');
	});
});

describe('a ConfirmDialog that asks for a reason', () => {
	it('keeps the reason on Escape once it is typed', async () => {
		await render(ConfirmDialog, { open: true, title: "I can't do this one", consequence: undefined, confirmLabel: 'Send', onConfirm: vi.fn(), children: field });
		await userEvent.fill(reason(), 'Away');

		await userEvent.keyboard('{Escape}{Escape}');

		await expect.element(reason()).toBeVisible();
		await expect.element(reason()).toHaveValue('Away');
	});
});
