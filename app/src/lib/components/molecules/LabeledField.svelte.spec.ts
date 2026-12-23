import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { componentOf } from '#testing/componentOf.js';
import LabeledField from './LabeledField.svelte';
import type { Properties as LabeledFieldProperties } from './LabeledField.types.js';
import type { ControlProperties } from './LabeledField.types.js';
import InlineCheckbox from './harness/InlineCheckbox.svelte';

function inputSnippet() {
	return createRawSnippet<[ControlProperties]>((control) => ({
		render: () => `<input type="text" />`,
		setup: (element) => {
			const { id, describedBy, invalid, width } = control();
			const input = element as HTMLInputElement;
			input.id = id;
			input.setAttribute('aria-invalid', String(invalid));
			if (typeof describedBy === 'string' && describedBy !== '') input.setAttribute('aria-describedby', describedBy);
			// Written where the test can read it: the width is the control's
			// to apply, so this snippet stands in for the control (#1216).
			if (width !== undefined) input.dataset.width = String(width);
		}
	}));
}

type SetupOptions = Pick<LabeledFieldProperties, 'id' | 'error' | 'width' | 'isLabelHidden'> & { label?: string } & (
		| { orientation?: 'stacked'; hint?: string }
		| { orientation: 'inline' }
	);

async function setup({ label = 'Client name', ...rest }: SetupOptions = {}) {
	return render(componentOf<LabeledFieldProperties>(LabeledField), { label, children: inputSnippet(), ...rest });
}

describe('LabeledField.svelte', () => {
	it('associates the label with the control via a shared id', async () => {
		await setup({ label: 'Client name' });

		await expect.element(page.getByLabelText('Client name')).toBeInTheDocument();
	});

	it('keeps a label it does not draw, for assistive technology', async () => {
		await setup({ isLabelHidden: true });

		await expect.element(page.getByLabelText('Client name')).toBeVisible();
		expect(page.getByText('Client name').element().getBoundingClientRect().width).toBeLessThanOrEqual(1);
	});

	it('passes the width of the field through to the control', async () => {
		await setup({ width: 20 });

		await expect.element(page.getByLabelText('Client name')).toHaveAttribute('data-width', '20');
	});

	it('passes no width when the field states none', async () => {
		await setup();

		await expect.element(page.getByLabelText('Client name')).not.toHaveAttribute('data-width');
	});

	it('auto-generates a distinct id per instance', async () => {
		const { unmount } = await render(LabeledField, { label: 'A', children: inputSnippet() });
		const firstId = page.getByLabelText('A').element().id;
		await unmount();

		await render(LabeledField, { label: 'A', children: inputSnippet() });
		const secondId = page.getByLabelText('A').element().id;

		expect(firstId).not.toBe('');
		expect(secondId).not.toBe(firstId);
	});

	it('accepts a caller-supplied id', async () => {
		await setup({ id: 'client-first-name' });

		await expect.element(page.getByLabelText('Client name')).toHaveAttribute('id', 'client-first-name');
	});

	it('omits the error message and aria-describedby when there is no error', async () => {
		await setup();

		await expect.element(page.getByLabelText('Client name')).not.toHaveAttribute('aria-describedby');
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});

	it('renders the error message and wires it via aria-describedby when present', async () => {
		await setup({ error: 'Name is required' });

		const control = page.getByLabelText('Client name');
		const alert = page.getByRole('alert');
		await expect.element(alert).toHaveTextContent('Name is required');

		const describedBy = control.element().getAttribute('aria-describedby');
		expect(describedBy).not.toBeNull();
		expect(alert.element().id).toBe(describedBy);
	});

	/*
	 * Position, not just presence: GOV.UK's Error message sits between the
	 * hint and the control it refuses, and this rendered below the control
	 * until #475 opened the pages in a browser. Document order is what the
	 * eye reads down the page, so it is what is asserted.
	 */
	it('renders the error message above the control it refuses', async () => {
		await setup({ error: 'Name is required' });

		const alert = page.getByRole('alert').element();
		const control = page.getByLabelText('Client name').element();

		expect(alert.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('renders the hint above the error, and both above the control', async () => {
		await setup({ hint: 'The name she goes by', error: 'Name is required' });

		const hint = page.getByText('The name she goes by').element();
		const alert = page.getByRole('alert').element();

		expect(hint.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('marks the control invalid when there is an error', async () => {
		await setup({ error: 'Name is required' });

		await expect.element(page.getByLabelText('Client name')).toHaveAttribute('aria-invalid', 'true');
	});

	it('marks the control valid when there is no error', async () => {
		await setup();

		await expect.element(page.getByLabelText('Client name')).toHaveAttribute('aria-invalid', 'false');
	});

	it('defaults to stacked orientation, rendering the label before the control with no cluster wrapper', async () => {
		const { container } = await setup();

		const label = page.getByText('Client name').element();
		const control = page.getByLabelText('Client name').element();

		expect(label.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(container.querySelector('cluster-l')).toBeNull();
	});

	/*
	 * Regression, #425: "stacked" did not stack. A <label> is inline by
	 * default and a text input is inline-block, so the pair shared a line
	 * and every stacked field in the app read as label-beside-control.
	 * Asserted on computed style rather than markup, because the markup
	 * was already right and the rendering was not.
	 */
	it('puts a stacked label on its own line, above the control', async () => {
		const { container } = await setup();

		const label = container.querySelector('label') as HTMLLabelElement;
		const input = container.querySelector('input') as HTMLInputElement;

		expect(getComputedStyle(label).display).toBe('block');
		expect(input.getBoundingClientRect().top).toBeGreaterThanOrEqual(
			label.getBoundingClientRect().bottom
		);
	});

	it('renders the control before the label in inline orientation', async () => {
		await setup({ orientation: 'inline' });

		const label = page.getByText('Client name').element();
		const control = page.getByLabelText('Client name').element();

		expect(control.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	/*
	 * Regression, #510: an inline row that could not hold both items dropped
	 * the whole label onto its own line below the control -- an unlabeled
	 * control followed by a stray sentence. Reproduced at 320px (ADR-0024)
	 * with a label long enough that it cannot share a line with the control,
	 * the same shape as SignContract's consent checkbox. Asserted on the
	 * label's own top edge rather than markup, because the label staying
	 * beside the control -- not merely inside some wrapper -- is the thing
	 * that was broken.
	 */
	it('keeps a long inline label beside its control instead of dropping it to its own line, at 320px', async () => {
		await page.viewport(320, 400);
		const longLabel = 'I have read this contract and I am signing it electronically';
		await setup({ orientation: 'inline', label: longLabel });

		const control = page.getByLabelText(longLabel).element();
		const label = page.getByText(longLabel).element();

		expect(label.getBoundingClientRect().top).toBeLessThan(control.getBoundingClientRect().bottom);
	});

	/*
	 * #3613: a Checkbox and its label sat on two center lines, the box at the
	 * row's top and the text 10px lower, because the rule that centers the box
	 * in the first line was scoped to the field and never reached the control,
	 * which another component draws.
	 */
	it('puts a checkbox and the first line of its label on one center line', async () => {
		await render(InlineCheckbox, { label: 'Owes money' });
		await page.getByRole('checkbox').click();
		await expect.element(page.getByRole('checkbox')).toBeChecked();

		const box = page.getByRole('checkbox').element().getBoundingClientRect();
		const range = document.createRange();
		range.selectNodeContents(page.getByText('Owes money').element());
		const text = range.getBoundingClientRect();

		expect(Math.abs(box.top + box.height / 2 - (text.top + text.height / 2))).toBeLessThan(1);
	});
});
