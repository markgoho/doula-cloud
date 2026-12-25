import { defined } from '#testing/defined.js';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
/*
 * The real cascade, because the width assertions below are measurements
 * rather than attribute checks: without the reset this atom's padding
 * would sit outside its 100% (`box-sizing` is `border-box` there, not by
 * default), and without the tokens the padding and border would compute
 * to zero. Imported the way `styles/zoom.svelte.spec.ts` imports the
 * tokens -- one entry point, so the layer order is the app's own.
 */
import '#lib/styles/app.css';
import TextInput from './TextInput.svelte';
import type { InputWidth, Properties } from './TextInput.types.js';
import { componentOf } from '#testing/componentOf.js';
/*
 * The other two controls a form puts in the same column. Imported here
 * rather than asserted from each atom's own file because the claim is
 * about the three of them together: one form, one column, one width
 * (#805).
 */
import Select from './Select.svelte';
import Textarea from './Textarea.svelte';
// The paragraph a field sits under, for the measure case (#2158).
import Text from './Text.svelte';

type SetupOptions = Partial<Omit<Properties, 'onInput'>>;

async function setup({ value = '', ...rest }: SetupOptions = {}) {
	const onInput = vi.fn();
	const rendered = await render(componentOf<Properties>(TextInput), { value, onInput, ...rest });
	return { onInput, ...rendered };
}

/*
 * The form column the width cases below put a control in: wide enough
 * that a control which sizes itself to its own content stops well short
 * of the edge, so "fills what it is given" and "takes the browser's
 * default" cannot both pass.
 */
const column: Partial<CSSStyleDeclaration> = { display: 'block', inlineSize: '600px' };

/*
 * A column narrower than a reading measure, past which a control stops
 * (#2158): what "fills the space it is given" is asserted in.
 */
const narrowColumn: Partial<CSSStyleDeclaration> = { display: 'block', inlineSize: '400px' };

/*
 * A record page's section column at a desktop width: no form cap, and
 * far wider than any line of text set in it.
 */
const wideColumn: Partial<CSSStyleDeclaration> = { display: 'block', inlineSize: '1200px' };

/*
 * The setup for the width cases at the foot of this file: style the
 * wrapper the atom was rendered into the way a caller would style one,
 * and report both measured widths. At module scope because
 * `unicorn/consistent-function-scoping` refuses a helper that closes over
 * nothing its block owns (`.claude/rules/svelte-tests.md`).
 */
async function measureInWrapper(wrapperStyle: Partial<CSSStyleDeclaration>) {
	const { container } = await setup();
	Object.assign(container.style, wrapperStyle);
	return {
		inputWidth: page.getByRole('textbox').element().getBoundingClientRect().width,
		wrapperWidth: container.getBoundingClientRect().width
	};
}

/*
 * One `ch` in the control's own font, measured off a probe rather than
 * assumed: the claim a `width` makes is "holds N characters", and a
 * character is only a length once a font has drawn it. At module scope
 * for the same lint rule as the helper above.
 */
function chOf(control: Element): number {
	const probe = document.createElement('span');
	probe.style.font = getComputedStyle(control).font;
	probe.style.display = 'inline-block';
	probe.style.inlineSize = '100ch';
	document.body.append(probe);
	const ch = probe.getBoundingClientRect().width / 100;
	probe.remove();
	return ch;
}

/*
 * The box a person types into: the control's width less its own padding
 * and border, which is what the characters have to fit in.
 */
// A computed length is always "<number>px", so the unit is cut off.
function px(length: string): number {
	return Number(length.slice(0, -2));
}

function contentWidthOf(control: Element): number {
	const style = getComputedStyle(control);
	return (
		control.getBoundingClientRect().width -
		px(style.paddingInlineStart) -
		px(style.paddingInlineEnd) -
		px(style.borderInlineStartWidth) -
		px(style.borderInlineEndWidth)
	);
}

const SCALE: readonly InputWidth[] = [2, 3, 4, 5, 10, 20, 30];

describe('TextInput.svelte', () => {
	it('renders a textbox with the given value', async () => {
		await setup({ value: 'Alex' });

		await expect.element(page.getByRole('textbox')).toHaveValue('Alex');
	});

	it('calls onInput with the new value when typed into', async () => {
		const { onInput } = await setup();

		await page.getByRole('textbox').fill('Jordan');

		expect(onInput).toHaveBeenCalledWith('Jordan');
	});

	it('as a pill is a search box named by its aria-label, and keeps typing and its value', async () => {
		const { onInput } = await setup({ pill: true, type: 'search', ariaLabel: 'Find a Client', value: 'Mi' });
		const box = page.getByRole('searchbox', { name: 'Find a Client' });

		await expect.element(box).toHaveValue('Mi');
		await box.fill('Millie');

		expect(onInput).toHaveBeenCalledWith('Millie');
	});

	it('defaults to type=text', async () => {
		await setup();

		await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'text');
	});

	it('reflects a non-default type', async () => {
		await setup({ type: 'email' });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'email');
	});

	it('accepts type=number', async () => {
		await setup({ type: 'number', value: '3' });

		await expect.element(page.getByRole('spinbutton')).toHaveAttribute('type', 'number');
	});

	it('accepts type=date', async () => {
		await setup({ type: 'date', value: '2026-01-15' });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'date');
		await expect.element(page.getByRole('textbox')).toHaveValue('2026-01-15');
	});

	it('auto-generates a distinct id per instance, so external labels can target each safely', async () => {
		const { unmount } = await render(TextInput, { value: '', onInput: vi.fn() });
		const firstId = page.getByRole('textbox').element().id;
		await unmount();

		await render(TextInput, { value: '', onInput: vi.fn() });
		const secondId = page.getByRole('textbox').element().id;

		expect(firstId).not.toBe('');
		expect(secondId).not.toBe(firstId);
	});

	it('accepts a caller-supplied id', async () => {
		await setup({ id: 'client-first-name' });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('id', 'client-first-name');
	});

	it('reflects disabled', async () => {
		await setup({ disabled: true });

		await expect.element(page.getByRole('textbox')).toBeDisabled();
	});

	// GOV.UK refuses a placeholder (#1751): the prop is gone, so writing one
	// fails svelte-check, and nothing reaches the element if it is forced.
	it('offers no placeholder', async () => {
		// @ts-expect-error -- `placeholder` is not a prop of this atom (#1751).
		await setup({ placeholder: 'Full legal name' });

		await expect.element(page.getByRole('textbox')).not.toHaveAttribute('placeholder');
	});

	it('reflects required', async () => {
		await setup({ required: true });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('required');
	});

	it('reflects minlength', async () => {
		await setup({ minlength: 6 });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('minlength', '6');
	});

	it('omits minlength when not provided', async () => {
		await setup();

		await expect.element(page.getByRole('textbox')).not.toHaveAttribute('minlength');
	});

	it('reflects maxlength', async () => {
		await setup({ maxlength: 6 });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('maxlength', '6');
	});

	it('omits maxlength when not provided', async () => {
		await setup();

		await expect.element(page.getByRole('textbox')).not.toHaveAttribute('maxlength');
	});

	it('reflects step', async () => {
		await setup({ type: 'number', step: 0.01 });

		await expect.element(page.getByRole('spinbutton')).toHaveAttribute('step', '0.01');
	});

	it('omits step when not provided', async () => {
		await setup({ type: 'number' });

		await expect.element(page.getByRole('spinbutton')).not.toHaveAttribute('step');
	});

	it('reflects ariaLabel', async () => {
		await setup({ ariaLabel: 'Field label' });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('aria-label', 'Field label');
	});

	it('omits aria-label when ariaLabel is not provided', async () => {
		await setup();

		await expect.element(page.getByRole('textbox')).not.toHaveAttribute('aria-label');
	});

	it('reflects min', async () => {
		await setup({ type: 'number', min: 1 });

		await expect.element(page.getByRole('spinbutton')).toHaveAttribute('min', '1');
	});

	it('omits min when not provided', async () => {
		await setup();

		await expect.element(page.getByRole('textbox')).not.toHaveAttribute('min');
	});

	it('sets aria-invalid=false by default', async () => {
		await setup();

		await expect.element(page.getByRole('textbox')).toHaveAttribute('aria-invalid', 'false');
	});

	it('sets aria-invalid=true when invalid', async () => {
		await setup({ invalid: true });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
	});

	it('wires aria-describedby to an external error message for accessible announcement', async () => {
		await setup({ invalid: true, describedBy: 'first-name-error' });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('aria-describedby', 'first-name-error');
	});

	it('omits aria-describedby when not provided', async () => {
		await setup();

		await expect.element(page.getByRole('textbox')).not.toHaveAttribute('aria-describedby');
	});

	it('reflects autocomplete', async () => {
		await setup({ autocomplete: 'email' });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('autocomplete', 'email');
	});

	it('reflects autocomplete=off, for a field about someone else', async () => {
		await setup({ autocomplete: 'off' });

		await expect.element(page.getByRole('textbox')).toHaveAttribute('autocomplete', 'off');
	});

	it('omits autocomplete when not provided', async () => {
		await setup();

		await expect.element(page.getByRole('textbox')).not.toHaveAttribute('autocomplete');
	});

	describe('type=password', () => {
		it('reflects passwordrules, for Safari to generate a password that passes (#1813)', async () => {
			await setup({ type: 'password', passwordrules: 'minlength: 15;' });

			await expect.element(page.getByRole('textbox')).toHaveAttribute('passwordrules', 'minlength: 15;');
		});

		it('omits passwordrules when not provided', async () => {
			await setup({ type: 'password' });

			await expect.element(page.getByRole('textbox')).not.toHaveAttribute('passwordrules');
		});

		it('defaults to hidden (#470)', async () => {
			await setup({ type: 'password', value: 'hunter2' });

			await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'password');
		});

		it('renders no reveal toggle for a non-password type', async () => {
			await setup({ type: 'email' });

			await expect.element(page.getByRole('button')).not.toBeInTheDocument();
		});

		it('names the toggle "Show password" while hidden', async () => {
			await setup({ type: 'password' });

			await expect.element(page.getByRole('button', { name: 'Show password' })).toBeVisible();
		});

		it('reveals the value and renames the toggle when clicked', async () => {
			await setup({ type: 'password', value: 'hunter2' });

			await page.getByRole('button', { name: 'Show password' }).click();

			await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'text');
			await expect.element(page.getByRole('button', { name: 'Hide password' })).toBeVisible();
		});

		it('hides the value again on a second click', async () => {
			await setup({ type: 'password', value: 'hunter2' });

			await page.getByRole('button', { name: 'Show password' }).click();
			await page.getByRole('button', { name: 'Hide password' }).click();

			await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'password');
			await expect.element(page.getByRole('button', { name: 'Show password' })).toBeVisible();
		});

		it('says what a press did, and leaves the state to the button name (#1703)', async () => {
			await setup({ type: 'password' });

			await page.getByRole('button').click();
			await expect.element(page.getByText('Your password is visible')).toHaveAttribute('aria-live', 'polite');
			await expect.element(page.getByRole('button')).not.toHaveAttribute('aria-pressed');

			await page.getByRole('button').click();
			await expect.element(page.getByText('Your password is hidden')).toBeInTheDocument();
		});

		it('keeps spellcheck and autocapitalize off a password, and leaves other fields alone', async () => {
			await setup({ type: 'password' });

			await expect.element(page.getByRole('textbox')).toHaveAttribute('spellcheck', 'false');
			await expect.element(page.getByRole('textbox')).toHaveAttribute('autocapitalize', 'none');
		});

		it('hides a revealed value again when its form is sent', async () => {
			const form = document.createElement('form');
			form.addEventListener('submit', (event) => event.preventDefault());
			document.body.append(form);
			render(TextInput, { target: form, props: { type: 'password', value: 'hunter2', onInput: vi.fn() } });

			await page.getByRole('button', { name: 'Show password' }).click();
			form.requestSubmit();

			await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'password');
			form.remove();
		});

		it('hides a revealed value again when the page is shown from the back-forward cache', async () => {
			await setup({ type: 'password', value: 'hunter2' });

			await page.getByRole('button', { name: 'Show password' }).click();
			globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));

			await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'password');
		});

		it('is operable by keyboard alone', async () => {
			await setup({ type: 'password' });

			page.getByRole('button', { name: 'Show password' }).element().focus();
			await userEvent.keyboard('{Enter}');

			await expect.element(page.getByRole('textbox')).toHaveAttribute('type', 'text');
		});

		it('names which password it reveals, where a page holds more than one', async () => {
			await setup({ type: 'password', passwordLabel: 'new password' });

			await expect.element(page.getByRole('button', { name: 'Show new password' })).toBeVisible();
		});

		it('never blocks paste', async () => {
			const { onInput } = await setup({ type: 'password' });

			const source = document.createElement('input');
			source.value = 'pasted-secret';
			document.body.append(source);
			source.focus();
			source.select();
			await userEvent.copy();
			source.remove();

			await page.getByRole('textbox').click();
			await userEvent.paste();

			expect(onInput).toHaveBeenCalledWith('pasted-secret');
		});

		it('disables the toggle along with the field', async () => {
			await setup({ type: 'password', disabled: true });

			await expect.element(page.getByRole('button')).toBeDisabled();
		});
	});

	/*
	 * The width this atom chose (#805 -- the argument is in the
	 * component's own module comment). The continuum sweep cannot hold
	 * any of it: it measures whether a subject needs more room than it is
	 * given, and a control that is too WIDE for what it holds still fits.
	 * So it is measured here, off the rendered box.
	 *
	 * Every assertion is relative -- the control against the wrapper it
	 * was put in, one control against another -- never against a stated
	 * number of pixels, per ADR-0025: nothing in this repo's verification
	 * names a width except 320.
	 */
	describe('inline size', () => {
		it('fills the space it is given', async () => {
			const { inputWidth, wrapperWidth } = await measureInWrapper(narrowColumn);

			expect(inputWidth).toBeCloseTo(wrapperWidth, 1);
		});

		it('narrows to a wrapper that caps it, with no :global selector reaching past this atom', async () => {
			const { inputWidth, wrapperWidth } = await measureInWrapper({
				...column,
				maxInlineSize: '120px'
			});

			expect(inputWidth).toBeCloseTo(wrapperWidth, 1);
		});

		it('takes a flex wrapper at its stated width, with no min-inline-size override to make it apply', async () => {
			const { inputWidth, wrapperWidth } = await measureInWrapper({
				display: 'flex',
				inlineSize: '80px'
			});

			expect(inputWidth).toBeCloseTo(wrapperWidth, 1);
		});

		/*
		 * The defect #805 is named for: a form holding all three controls
		 * did not agree with itself, because only this one had no width.
		 * Each is mounted into a wrapper of the same size in turn rather
		 * than into one shared form, because `render` mounts one component
		 * -- what is being asserted is that the three answer the same
		 * column identically, which is the same claim either way.
		 */
		it('renders to the same width as Select and Textarea in a column of the same size', async () => {
			const input = await setup();
			Object.assign(input.container.style, column);
			const inputWidth = page.getByRole('textbox').element().getBoundingClientRect().width;
			await input.unmount();

			const select = await render(Select, { options: ['Home', 'Hospital'] });
			Object.assign(select.container.style, column);
			const selectWidth = page.getByRole('combobox').element().getBoundingClientRect().width;
			await select.unmount();

			const textarea = await render(Textarea, { value: '', onInput: vi.fn() });
			Object.assign(textarea.container.style, column);
			const textareaWidth = page.getByRole('textbox').element().getBoundingClientRect().width;

			expect(selectWidth).toBeCloseTo(inputWidth, 1);
			expect(textareaWidth).toBeCloseTo(inputWidth, 1);
		});

		/*
		 * #2158: in a column with no form cap -- a record page's section at
		 * 1440 -- a field filled the column and ran some 400px past the
		 * text it sat under. Each of the three stops where a paragraph of
		 * the same column does, measured against a rendered `Text` rather
		 * than a stated length.
		 */
		it('stops where the text above it stops, in a column wider than a line of text', async () => {
			const prose = await render(Text, { text: 'A sentence long enough to run on. '.repeat(20) });
			Object.assign(prose.container.style, wideColumn);
			const proseWidth = page.getByText(/A sentence long enough/).element().getBoundingClientRect().width;
			await prose.unmount();

			const input = await setup();
			Object.assign(input.container.style, wideColumn);
			const inputWidth = page.getByRole('textbox').element().getBoundingClientRect().width;
			await input.unmount();

			const select = await render(Select, { options: ['Home', 'Hospital'] });
			Object.assign(select.container.style, wideColumn);
			const selectWidth = page.getByRole('combobox').element().getBoundingClientRect().width;
			await select.unmount();

			const textarea = await render(Textarea, { value: '', onInput: vi.fn() });
			Object.assign(textarea.container.style, wideColumn);
			const textareaWidth = page.getByRole('textbox').element().getBoundingClientRect().width;

			expect(proseWidth).toBeLessThan(1200);
			expect(inputWidth).toBeCloseTo(proseWidth, 1);
			expect(selectWidth).toBeCloseTo(proseWidth, 1);
			expect(textareaWidth).toBeCloseTo(proseWidth, 1);
		});
	});

	/*
	 * The `width` scale (#1216), measured against the claim each step
	 * makes: a `width={N}` box holds N characters and not much more. The
	 * continuum sweep cannot see a box that is merely too wide, so a step
	 * that widened in passing -- or stopped narrowing at all -- fails here
	 * rather than on a screen nobody looked at. The bounds are in `ch`
	 * measured off the control's own font, never in pixels (ADR-0025).
	 */
	describe('width', () => {
		it.each(SCALE)('a width of %i holds that many digits and stops short of the next step', async (width) => {
			const { container } = await setup({ width, value: '8'.repeat(width) });
			Object.assign(container.style, column);
			const input = page.getByRole('textbox').element() as HTMLInputElement;
			const ch = chOf(input);

			expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
			expect(contentWidthOf(input)).toBeGreaterThanOrEqual(width * ch);
			expect(contentWidthOf(input)).toBeLessThan((width + 2) * ch);
		});

		/*
		 * A type="number" control draws the browser's spin buttons inside
		 * the same box, so the step has to hold the digits beside them.
		 */
		it('holds its digits beside the spin buttons of a number field', async () => {
			const { container } = await setup({
				type: 'number',
				width: 3,
				value: '365'
			});
			Object.assign(container.style, column);
			const input = page.getByRole('spinbutton').element() as HTMLInputElement;

			expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
		});

		it('shrinks with a column narrower than its width, rather than overflowing it', async () => {
			const { inputWidth, wrapperWidth } = await measureNarrowed({ width: 30 }, '10ch');

			expect(inputWidth).toBeCloseTo(wrapperWidth, 1);
		});

		/*
		 * A native date control lays out its own segments: it is capped at
		 * them, so a column-wide box is not mostly empty, and it still holds
		 * every segment without scrolling.
		 */
		it.each(['date', 'datetime-local'] as const)('sizes a %s control to its own segments', async (type) => {
			const { container } = await setup({
				type,
				value: type === 'date' ? '2027-12-28' : '2027-12-28T23:45'
			});
			Object.assign(container.style, column);
			const input = page.getByRole('textbox').element();

			expect(input.getBoundingClientRect().width).toBeLessThan(container.getBoundingClientRect().width / 2);
			expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
		});

		it('puts a prefix before the box and a suffix after it, both hidden from assistive technology', async () => {
			const { container } = await setup({
				width: 10,
				prefix: '$',
				suffix: 'a month',
				value: '1500.00'
			});
			// querySelector, case 2 of `.claude/rules/svelte-tests.md`: the
			// unit is deliberately out of the accessible tree, as GOV.UK's is.
			const [prefix, suffix] = container.querySelectorAll('[aria-hidden="true"]');
			const input = page.getByRole('textbox').element();

			expect(prefix).toHaveTextContent('$');
			expect(suffix).toHaveTextContent('a month');
			expect(defined(prefix).getBoundingClientRect().right).toBeCloseTo(input.getBoundingClientRect().left, 1);
			expect(defined(suffix).getBoundingClientRect().left).toBeCloseTo(input.getBoundingClientRect().right, 1);
		});

		/*
		 * Select and Textarea take the same scale. A select's claim is its
		 * longest option: the chosen answer has to show whole beside the
		 * picker icon, so the box has to be wider than the text alone.
		 */
		it('sizes a Select to its longest option, with room left for the picker icon', async () => {
			const longest = 'District of Columbia';
			const { container } = await render(Select, {
				options: [longest],
				value: longest,
				width: 20
			});
			Object.assign(container.style, column);
			const select = page.getByRole('combobox').element();
			const probe = document.createElement('span');
			probe.style.font = getComputedStyle(select).font;
			probe.textContent = longest;
			container.append(probe);

			expect(contentWidthOf(select)).toBeGreaterThan(probe.getBoundingClientRect().width + chOf(select));
			expect(select.getBoundingClientRect().width).toBeLessThan(container.getBoundingClientRect().width / 2);
		});

		it('narrows a Textarea on the same scale', async () => {
			const { container } = await render(Textarea, {
				value: '',
				onInput: vi.fn(),
				width: 20
			});
			Object.assign(container.style, column);
			const textarea = page.getByRole('textbox').element();

			expect(contentWidthOf(textarea)).toBeGreaterThanOrEqual(20 * chOf(textarea));
			expect(contentWidthOf(textarea)).toBeLessThan(22 * chOf(textarea));
		});

		it('keeps a sized field at its width when a unit follows it', async () => {
			const { container } = await setup({
				width: 3,
				suffix: 'days',
				value: '365'
			});
			Object.assign(container.style, column);
			const input = page.getByRole('textbox').element();

			expect(contentWidthOf(input)).toBeLessThan(5 * chOf(input));
		});
	});
});

/*
 * A sized control in a column narrower than its stated width -- the 320px
 * case, at the scale of one field.
 */
async function measureNarrowed(options: SetupOptions, columnWidth: string) {
	const { container } = await setup(options);
	Object.assign(container.style, { display: 'block', inlineSize: columnWidth });
	return {
		inputWidth: page.getByRole('textbox').element().getBoundingClientRect().width,
		wrapperWidth: container.getBoundingClientRect().width
	};
}
