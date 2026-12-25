import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Drawer from './Drawer.svelte';

const CONTENT = createRawSnippet(() => ({ render: () => '<p>drawer content</p>' }));
const HEADING = 'Send feedback to DoulaCloud';

/*
 * Past 30rem (480px) the panel renders at its own fixed 30rem and opens
 * non-modal (`show()`); under it, `min(30rem, 100%)` resolves to 100% and
 * it opens as a modal (`showModal()`) -- Drawer.svelte's own `isFullWidth()`,
 * driven by the `@container drawer-scope` rule its stylesheet declares. The
 * viewport is pinned in every test rather than left to the runner's default,
 * the same reason `StaffTopBar.svelte.spec.ts` pins one: a default under
 * 30rem would make every "wide" assertion below fail for a reason that has
 * nothing to do with Drawer.
 */
const WIDE = [800, 900] as const;
const NARROW = [320, 700] as const;
const PANEL_WIDTH_PX = 480; // 30rem at the browser's default 16px root font-size.

async function setup({ open = false, heading = HEADING } = {}) {
	return render(Drawer, { open, heading, children: CONTENT });
}

describe('Drawer', () => {
	it('renders nothing visible when closed', async () => {
		await page.viewport(...WIDE);
		await setup();

		await expect.element(page.getByText('drawer content')).not.toBeVisible();
	});

	it('has a heading and a visible Close button once open', async () => {
		await page.viewport(...WIDE);
		await setup({ open: true });

		await expect
			.element(page.getByRole('heading', { level: 2, name: HEADING }))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Close' })).toBeVisible();
	});

	it('carries the heading as its accessible name', async () => {
		await page.viewport(...WIDE);
		await setup({ open: true });

		await expect.element(page.getByRole('dialog', { name: HEADING })).toBeVisible();
	});

	it('says what it is about in one line under the heading', async () => {
		await page.viewport(...WIDE);
		await render(Drawer, { open: true, heading: HEADING, description: 'January 10 and 11', children: CONTENT });

		await expect.element(page.getByText('January 10 and 11')).toBeVisible();
	});

	it.each([WIDE, NARROW])('puts focus in the first field of a form when told to, at %ipx', async (width, height) => {
		await page.viewport(width, height);
		const form = createRawSnippet(() => ({ render: () => '<form><label>First <input name="first" /></label></form>' }));
		await render(Drawer, { open: true, heading: HEADING, initialFocus: 'first-field', children: form });

		await expect.element(page.getByLabelText('First')).toHaveFocus();
	});

	it.each([WIDE, NARROW])('lands focus again when its content is swapped while it is open, at %ipx (#4547)', async (width, height) => {
		await page.viewport(width, height);
		const list = createRawSnippet(() => ({ render: () => '<button type="button">Add one</button>' }));
		const form = createRawSnippet(() => ({ render: () => '<form><label>First <input name="first" /></label></form>' }));
		const { rerender } = await render(Drawer, { open: true, heading: HEADING, initialFocus: 'panel', children: list });
		await page.getByRole('button', { name: 'Add one' }).click();

		await rerender({ initialFocus: 'first-field', children: form });
		await expect.element(page.getByLabelText('First')).toHaveFocus();

		await rerender({ initialFocus: 'panel', children: list });
		await expect.element(page.getByRole('dialog')).toHaveFocus();
	});

	it('leaves focus where it is when a swap did not take it', async () => {
		await page.viewport(...WIDE);
		const form = createRawSnippet(() => ({ render: () => '<form><label>First <input name="first" /></label></form>' }));
		const { rerender } = await render(Drawer, { open: true, heading: HEADING, initialFocus: 'panel', children: CONTENT });
		const close = page.getByRole('button', { name: 'Close' });
		(close.element() as HTMLElement).focus();

		await rerender({ initialFocus: 'first-field', children: form });
		await expect.element(page.getByLabelText('First')).toBeVisible();
		await expect.element(close).toHaveFocus();
	});

	it('falls back to the panel when it holds no field', async () => {
		await page.viewport(...WIDE);
		await render(Drawer, { open: true, heading: HEADING, initialFocus: 'first-field', children: CONTENT });

		await expect.element(page.getByRole('dialog')).toHaveFocus();
	});

	it('rounds every corner with the panel radius once it floats beside the screen, and none at full width', async () => {
		/*
		 * The one token only, so the slide's own tokens stay undefined and the panel is measured at rest.
		 */
		document.documentElement.style.setProperty('--radius-panel', '26px');
		await page.viewport(...WIDE);
		await setup({ open: true });
		const radiusOf = () => getComputedStyle(page.getByRole('dialog').element()).borderRadius;
		expect(radiusOf()).toBe('26px');

		await page.viewport(...NARROW);
		await expect.poll(radiusOf).toBe('0px');
		document.documentElement.style.removeProperty('--radius-panel');
	});

	it('floats in from the edges with an edge and a shadow beside the screen, and fills it at full width', async () => {
		const tokens = { '--space-3': '12px', '--border-thin': '1px', '--shadow-drawer': '0 8px 48px black' };
		for (const [name, value] of Object.entries(tokens)) document.documentElement.style.setProperty(name, value);
		onTestFinished(() => {
			for (const name of Object.keys(tokens)) document.documentElement.style.removeProperty(name);
		});
		await page.viewport(...WIDE);
		await setup({ open: true });
		const dialog = page.getByRole('dialog').element();
		const room = document.documentElement;

		const floating = dialog.getBoundingClientRect();
		expect([floating.top, room.clientWidth - floating.right, room.clientHeight - floating.bottom]).toEqual([12, 12, 12]);
		expect(getComputedStyle(dialog).borderTopWidth).toBe('1px');
		expect(getComputedStyle(dialog).boxShadow).not.toBe('none');

		await page.viewport(...NARROW);
		await expect.poll(() => dialog.getBoundingClientRect().width).toBe(room.clientWidth);
		expect(dialog.getBoundingClientRect().height).toBe(room.clientHeight);
		expect(getComputedStyle(dialog).borderTopWidth).toBe('0px');
		expect(getComputedStyle(dialog).boxShadow).toBe('none');
	});

	it('scrolls its body while the heading and the close button stay in place', async () => {
		await page.viewport(WIDE[0], 400);
		const tall = createRawSnippet(() => ({ render: () => '<div style="block-size: 3000px">tall</div>' }));
		await render(Drawer, { open: true, heading: HEADING, children: tall });
		await expect.element(page.getByRole('dialog')).toBeVisible();
		const heading = page.getByRole('heading', { level: 2, name: HEADING }).element();
		const before = heading.getBoundingClientRect().top;
		const body = page.getByText('tall').element().parentElement!;

		body.scrollTop = 500;

		expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
		expect(heading.getBoundingClientRect().top).toBe(before);
		await expect.element(page.getByRole('button', { name: 'Close' })).toBeVisible();
	});

	it('stays over what the screen draws after it, so its controls can be pressed (#3298)', async () => {
		await page.viewport(...WIDE);
		await setup({ open: true });
		const later = document.createElement('div');
		later.style.cssText = 'position: absolute; inset: 0; isolation: isolate';
		document.body.append(later);

		await expect.poll(() => page.getByRole('dialog').element().contains(document.elementFromPoint(WIDE[0] - 100, 300))).toBe(true);
		later.remove();
	});

	it('draws its close button round', async () => {
		document.documentElement.style.setProperty('--radius-pill', '999px');
		await page.viewport(...WIDE);
		await setup({ open: true });

		const button = page.getByRole('button', { name: 'Close' }).element();

		expect(getComputedStyle(button).borderTopLeftRadius).toBe('999px');
		document.documentElement.style.removeProperty('--radius-pill');
	});

	// A caller's own control (#1522) names this
	// element via aria-controls -- a dangling reference to no id fails the
	// accessibility scan.
	it('carries the id a caller passes, for a control to name via aria-controls', async () => {
		await page.viewport(...WIDE);
		await render(Drawer, { open: true, heading: HEADING, id: 'feedback-drawer', children: CONTENT });

		await expect
			.element(page.getByRole('dialog', { name: HEADING }))
			.toHaveAttribute('id', 'feedback-drawer');
	});

	/*
	 * The whole point of never wrapping the dialog in `{#if open}`: a
	 * caller's own state inside `children` -- here a plain <input>, since
	 * the Feedback form's own unsent draft is exactly this shape -- is the
	 * same DOM node before and after a close, never torn down and rebuilt.
	 */
	it('keeps its contents mounted while closed, so a draft survives close and reopen', async () => {
		await page.viewport(...WIDE);
		const draft = createRawSnippet(() => ({
			render: () => '<label>Draft <input aria-label="Draft" /></label>'
		}));
		const { rerender } = await render(Drawer, { open: true, heading: HEADING, children: draft });
		await page.getByLabelText('Draft').fill('unsent text');

		await rerender({ open: false, heading: HEADING, children: draft });
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		await rerender({ open: true, heading: HEADING, children: draft });

		await expect.element(page.getByLabelText('Draft')).toHaveValue('unsent text');
	});

	/*
	 * AC1 ("slides in from the inline end... the screen under it does not
	 * move or reflow") and AC2 ("its width is min(30rem, 100%)") caught the
	 * wrong-edge regression (ed0d5060) only because a person looked at the
	 * rendered page -- neither was asserted here. `right` flush against the
	 * viewport's own width is the inline-end edge in this app's LTR-only
	 * content (no test above puts it anywhere else); `scrollWidth` unchanged
	 * is what "does not reflow" means for a `position: fixed` panel that
	 * contributes no box to the document's own flow.
	 */
	it.each([WIDE, NARROW])(
		"sits at the inline end, less its gap (none is defined here), at the AC's own width, and does not reflow the page, at %ipx",
		async (width, height) => {
			await page.viewport(width, height);
			const scrollWidthBeforeOpen = document.documentElement.scrollWidth;

			await setup({ open: true });

			const box = page.getByRole('dialog').element().getBoundingClientRect();
			expect(box.right).toBe(width);
			expect(box.width).toBe(Math.min(PANEL_WIDTH_PX, width));
			expect(document.documentElement.scrollWidth).toBe(scrollWidthBeforeOpen);
		}
	);
});

/*
 * A real button in the document, focused before the drawer opens and
 * handed back so a test can assert focus returned to it -- the same shape
 * `Dialog.svelte.spec.ts`'s own "gives focus back" test uses, `rerender`
 * rather than a click so the trigger is a plain DOM element the drawer
 * never has to know about (Drawer renders no trigger of its own).
 */
async function setupOpenFromTrigger() {
	const trigger = document.createElement('button');
	trigger.textContent = 'Open';
	document.body.append(trigger);
	trigger.focus();

	const rendered = await render(Drawer, { open: false, heading: HEADING, children: CONTENT });
	await rendered.rerender({ open: true, heading: HEADING, children: CONTENT });
	await expect.element(page.getByRole('dialog')).toBeVisible();

	return { ...rendered, trigger };
}

describe('when it takes the full width (a narrow screen)', () => {
	it('is modal: the background is inert and focus stays in it', async () => {
		await page.viewport(...NARROW);
		await setupOpenFromTrigger();

		expect(page.getByRole('dialog').element().contains(document.activeElement)).toBe(true);
	});
});

describe('when it is narrower than the full width', () => {
	it('leaves the uncovered screen interactive', async () => {
		await page.viewport(...WIDE);
		const outside = document.createElement('button');
		outside.textContent = 'Elsewhere on the screen';
		document.body.append(outside);
		await setupOpenFromTrigger();

		outside.focus();

		expect(document.activeElement).toBe(outside);
		outside.remove();
	});

	/*
	 * The uncovered screen stays interactive, so a person can be focused
	 * out there when she presses Escape -- a listener on the dialog alone
	 * would never hear it.
	 */
	it('still closes on Escape while focus is on the uncovered screen', async () => {
		await page.viewport(...WIDE);
		const outside = document.createElement('button');
		outside.textContent = 'Elsewhere on the screen';
		document.body.append(outside);
		await setupOpenFromTrigger();
		outside.focus();

		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		outside.remove();
	});

	it('stays open on Escape that closes a confirmation opened over it', async () => {
		await page.viewport(...WIDE);
		await setupOpenFromTrigger();
		const confirmation = document.createElement('dialog');
		confirmation.setAttribute('aria-label', 'Archive this question?');
		document.body.append(confirmation);
		confirmation.showModal();

		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByRole('dialog', { name: 'Archive this question?' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('dialog', { name: HEADING })).toBeVisible();
		confirmation.remove();
	});

	it('does nothing on Escape while closed', async () => {
		await page.viewport(...WIDE);
		const { rerender } = await setup();

		await userEvent.keyboard('{Escape}');
		await rerender({ open: true, heading: HEADING, children: CONTENT });

		await expect.element(page.getByRole('dialog')).toBeVisible();
	});
});

describe.each([
	['takes the full width (a narrow screen)', NARROW],
	['is narrower than the full width', WIDE]
] as const)('when it %s', (_width, viewport) => {
	it('closes on Escape and returns focus to the opener', async () => {
		await page.viewport(viewport[0], viewport[1]);
		const { trigger } = await setupOpenFromTrigger();

		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		expect(document.activeElement).toBe(trigger);
		trigger.remove();
	});

	it('returns focus to the opener on Close', async () => {
		await page.viewport(viewport[0], viewport[1]);
		const { trigger } = await setupOpenFromTrigger();

		await page.getByRole('button', { name: 'Close' }).click();

		expect(document.activeElement).toBe(trigger);
		trigger.remove();
	});

	it("returns focus to the opener on the caller's own close, for example after a send", async () => {
		await page.viewport(viewport[0], viewport[1]);
		const { trigger, rerender } = await setupOpenFromTrigger();

		await rerender({ open: false, heading: HEADING, children: CONTENT });

		expect(document.activeElement).toBe(trigger);
		trigger.remove();
	});
});
