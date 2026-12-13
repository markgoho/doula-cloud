import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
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

	it('holds a wide dialog to one width whatever its content, so a form and its check step match (#3097)', async () => {
		await page.viewport(1000, 800);
		const short = createRawSnippet(() => ({ render: () => '<p>Check</p>' }));
		const long = createRawSnippet(() => ({ render: () => '<p>A form with a good deal more to say in a single line of its own</p>' }));
		const widthOf = async (children: typeof short) => {
			const { unmount } = await render(Dialog, { open: true, label: 'Wide', isWide: true, children });
			await expect.element(page.getByRole('dialog')).toBeVisible();
			const width = page.getByRole('dialog').element().getBoundingClientRect().width;
			unmount();
			return width;
		};

		expect(await widthOf(short)).toBe(await widthOf(long));
	});

	it('keeps a long form’s closing Buttons inside the dialog while the body scrolls', async () => {
		const longForm = createRawSnippet(() => ({
			render: () =>
				'<form><label>First <input name="first" /></label><div style="block-size: 4000px"></div><cluster-l><button type="button">Send</button><button type="button">Cancel</button></cluster-l></form>'
		}));
		render(Dialog, { open: true, label: 'Long form', children: longForm });
		await expect.element(page.getByRole('dialog')).toBeVisible();

		const dialog = page.getByRole('dialog').element();
		expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight);
		const row = page.getByRole('button', { name: 'Send' }).element().parentElement!.getBoundingClientRect();
		const frame = dialog.getBoundingClientRect();

		expect(row.bottom).toBeLessThanOrEqual(frame.bottom);
		expect(row.top).toBeGreaterThanOrEqual(frame.top);
	});

	it('puts focus in the first field of a form it opens, not on a heading it holds', async () => {
		const withHeading = createRawSnippet(() => ({
			render: () => '<form><h3 tabindex="-1">Heading</h3><label>First <input name="first" /></label></form>'
		}));
		render(Dialog, { open: true, label: 'A form', children: withHeading });

		await expect.element(page.getByLabelText('First')).toHaveFocus();
	});

	it('puts focus on its heading when it holds no field', async () => {
		const noField = createRawSnippet(() => ({
			render: () => '<div><h2>Heading</h2><a href="#x">A link</a></div>'
		}));
		render(Dialog, { open: true, label: 'No field', children: noField });

		await expect.element(page.getByRole('heading', { name: 'Heading' })).toHaveFocus();
	});

	it('puts focus on its heading, not the first field, when told to', async () => {
		const rowsThenField = createRawSnippet(() => ({
			render: () => '<div><h2>Heading</h2><button type="button">Take off</button><label>First <input name="first" /></label></div>'
		}));
		render(Dialog, { open: true, label: 'Rows first', initialFocus: 'heading', children: rowsThenField });

		await expect.element(page.getByRole('heading', { name: 'Heading' })).toHaveFocus();
	});

	it('leaves focus to the browser when it holds neither a field nor a heading', async () => {
		const bare = createRawSnippet(() => ({ render: () => '<div><button type="button">Only</button></div>' }));
		render(Dialog, { open: true, label: 'Bare', children: bare });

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
