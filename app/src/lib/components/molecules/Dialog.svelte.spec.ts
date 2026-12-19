import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/tokens.css';
import Dialog from './Dialog.svelte';

const CONTENT = createRawSnippet(() => ({ render: () => '<p>dialog content</p>' }));

async function setup({ open = false } = {}) {
	return render(Dialog, { open, label: 'Example dialog', children: CONTENT });
}

describe('Dialog', () => {
	it('renders nothing visible when closed', async () => {
		await setup();

		await expect.element(page.getByText('dialog content')).not.toBeVisible();
	});

	it('shows its content once open', async () => {
		await setup({ open: true });

		await expect.element(page.getByRole('dialog')).toBeVisible();
		await expect.element(page.getByText('dialog content')).toBeVisible();
	});

	it('carries the label as its accessible name', async () => {
		await setup({ open: true });

		await expect.element(page.getByRole('dialog', { name: 'Example dialog' })).toBeVisible();
	});

	it('has no overflow of its own, so it cannot hide content that scrolls (ADR-0077)', async () => {
		await setup({ open: true });

		const style = getComputedStyle(page.getByRole('dialog').element());

		expect(style.overflowY).toBe('visible');
		expect(style.maxHeight).toBe('none');
	});

	it('is as tall as what it holds, and no taller than the window, at 320px', async () => {
		await page.viewport(320, 568);
		const quick = createRawSnippet(() => ({
			render: () =>
				'<div><h2>Take Anne-Marie Ochieng-Whitfield-Montgomery off this work</h2><p>Her Visits on this work stay on the schedule for someone else to take.</p><button type="button">Take her off</button><button type="button">Cancel</button></div>'
		}));
		await render(Dialog, { open: true, label: 'Quick act', children: quick });
		await expect.element(page.getByRole('dialog')).toBeVisible();

		const dialog = page.getByRole('dialog').element();

		expect(dialog.scrollHeight).toBeLessThanOrEqual(dialog.clientHeight);
		expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
		expect(dialog.getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight);
	});

	it('puts focus in the first field of a form it opens, not on a heading it holds', async () => {
		const withHeading = createRawSnippet(() => ({
			render: () => '<form><h3 tabindex="-1">Heading</h3><label>First <input name="first" /></label></form>'
		}));
		await render(Dialog, { open: true, label: 'A form', children: withHeading });

		await expect.element(page.getByLabelText('First')).toHaveFocus();
	});

	it('puts focus on its heading when it holds no field', async () => {
		const noField = createRawSnippet(() => ({
			render: () => '<div><h2>Heading</h2><a href="#x">A link</a></div>'
		}));
		await render(Dialog, { open: true, label: 'No field', children: noField });

		await expect.element(page.getByRole('heading', { name: 'Heading' })).toHaveFocus();
	});

	it('puts focus on its heading, not the first field, when told to', async () => {
		const rowsThenField = createRawSnippet(() => ({
			render: () => '<div><h2>Heading</h2><button type="button">Take off</button><label>First <input name="first" /></label></div>'
		}));
		await render(Dialog, { open: true, label: 'Rows first', initialFocus: 'heading', children: rowsThenField });

		await expect.element(page.getByRole('heading', { name: 'Heading' })).toHaveFocus();
	});

	it('leaves focus to the browser when it holds neither a field nor a heading', async () => {
		const bare = createRawSnippet(() => ({ render: () => '<div><button type="button">Only</button></div>' }));
		await render(Dialog, { open: true, label: 'Bare', children: bare });

		await expect.element(page.getByRole('button', { name: 'Only' })).toHaveFocus();
	});

	/*
	 * The `close` event fires on Escape and on any close() call, so this
	 * one assertion covers both -- and it's what keeps the bindable `open`
	 * in sync when the browser is the one that closed the dialog.
	 */
	it('closes on Escape and syncs `open` back to false', async () => {
		await setup({ open: true });
		await expect.element(page.getByRole('dialog')).toBeVisible();

		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	/*
	 * Real Chromium (vitest browser mode), not jsdom, so showModal()'s
	 * platform focus-return genuinely runs here -- this is not a stand-in
	 * for the Playwright e2e suite, it exercises the same mechanism.
	 */
	it('gives focus back to whatever opened it', async () => {
		const trigger = document.createElement('button');
		trigger.textContent = 'Open';
		document.body.append(trigger);
		trigger.focus();
		expect(document.activeElement).toBe(trigger);

		const { rerender } = await setup({ open: false });
		await rerender({ open: true, label: 'Example dialog', children: CONTENT });
		await expect.element(page.getByRole('dialog')).toBeVisible();

		await rerender({ open: false, label: 'Example dialog', children: CONTENT });
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

		expect(document.activeElement).toBe(trigger);
		trigger.remove();
	});
});
