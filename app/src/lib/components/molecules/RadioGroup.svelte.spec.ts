import { page, userEvent } from 'vitest/browser';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import RadioGroup from './RadioGroup.svelte';
/*
 * The real stylesheet, so the layout regression below measures the row a
 * person sees: without it `cluster-l` is an unstyled inline element and
 * the defect it had cannot be reproduced. Global, so it reaches every
 * test in this file, none of which asserts on what it changes.
 */
import '#lib/styles/app.css';

type Mode = 'signup' | 'login';

const options: { value: Mode; label: string }[] = [
	{ value: 'signup', label: "I'm new here -- create an account" },
	{ value: 'login', label: 'I already have an account -- sign in' }
];

interface SetupOptions {
	legend?: string;
	name?: string;
	value?: Mode;
}

async function setup({ legend = 'Mode', name, value = 'signup' }: SetupOptions = {}) {
	const onChange = vi.fn();
	await render(RadioGroup<Mode>, { legend, name, options, value, onChange });
	return { onChange };
}

describe('RadioGroup.svelte', () => {
	it('renders a fieldset with the given legend', async () => {
		await setup({ legend: 'Mode' });

		await expect.element(page.getByRole('group', { name: 'Mode' })).toBeInTheDocument();
	});

	it('renders an option for each entry in options', async () => {
		await setup();

		await expect.element(page.getByLabelText("I'm new here -- create an account")).toBeInTheDocument();
		await expect.element(page.getByLabelText('I already have an account -- sign in')).toBeInTheDocument();
	});

	it('reflects the given value as the checked option', async () => {
		await setup({ value: 'login' });

		await expect.element(page.getByLabelText('I already have an account -- sign in')).toBeChecked();
		await expect.element(page.getByLabelText("I'm new here -- create an account")).not.toBeChecked();
	});

	it('calls onChange with the selected option value when clicked', async () => {
		const { onChange } = await setup({ value: 'signup' });

		await page.getByLabelText('I already have an account -- sign in').click();

		expect(onChange).toHaveBeenCalledWith('login');
	});

	it('gives options in the same group a shared name so only one can be selected', async () => {
		await setup();

		const firstName = page.getByLabelText("I'm new here -- create an account").element().getAttribute('name');
		const secondName = page.getByLabelText('I already have an account -- sign in').element().getAttribute('name');

		expect(firstName).not.toBeNull();
		expect(firstName).toBe(secondName);
	});

	it('auto-generates a distinct name per instance, so unrelated groups do not collide', async () => {
		const { unmount } = await render(RadioGroup<Mode>, {
			legend: 'Mode',
			options,
			value: 'signup',
			onChange: vi.fn()
		});
		const firstName = page.getByLabelText("I'm new here -- create an account").element().getAttribute('name');
		await unmount();

		await render(RadioGroup<Mode>, { legend: 'Mode', options, value: 'signup', onChange: vi.fn() });
		const secondName = page.getByLabelText("I'm new here -- create an account").element().getAttribute('name');

		expect(firstName).not.toBe(secondName);
	});

	it('accepts a caller-supplied name', async () => {
		await setup({ name: 'mode' });

		await expect
			.element(page.getByLabelText("I'm new here -- create an account"))
			.toHaveAttribute('name', 'mode');
	});

	/*
	 * #464: a question page makes the group's name the page's own <h1>, so
	 * the Template already owns the <fieldset> and its <legend>. A second
	 * one here would nest fieldsets and announce the question twice.
	 */
	it('renders no fieldset and no legend when the group is unnamed', async () => {
		const { container } = await render(RadioGroup<Mode>, {
			options,
			value: 'signup',
			onChange: vi.fn()
		});

		expect(container.querySelectorAll('fieldset')).toHaveLength(0);
		expect(container.querySelectorAll('legend')).toHaveLength(0);
		await expect.element(page.getByLabelText("I'm new here -- create an account")).toBeVisible();
	});

	/*
	 * The duplicate-check page (#432) offers the Practice's existing Clients
	 * as options, and a name alone cannot tell two Sarahs apart -- the
	 * history and the consequence belong to the option.
	 */
	it('describes an option from its own description', async () => {
		const { container } = await render(RadioGroup<Mode>, {
			legend: 'Mode',
			options: [
				{ value: 'signup' as Mode, label: 'Sarah Whitfield', description: 'Added Mar 4, 2026.' },
				{ value: 'login' as Mode, label: 'No, this is a different person' }
			],
			value: 'signup',
			onChange: vi.fn()
		});

		const described = page.getByLabelText('Sarah Whitfield').element().getAttribute('aria-describedby');
		expect(container.querySelector(`#${described}`)?.textContent).toBe('Added Mar 4, 2026.');
		expect(
			page.getByLabelText('No, this is a different person').element().getAttribute('aria-describedby')
		).toBeNull();
	});

	/*
	 * #2143: the duplicate check's history line and what choosing the
	 * record does are two lines, each on its own, and still the one hint
	 * the radio is described by.
	 */
	it('sets each line of a several-line description on its own line, as one hint', async () => {
		const { container } = await render(RadioGroup<Mode>, {
			legend: 'Mode',
			options: [
				{ value: 'signup' as Mode, label: 'Sarah Whitfield', description: ['Added Mar 4, 2026', 'Keeps this record.'] },
				{ value: 'login' as Mode, label: 'No, this is a different person' }
			],
			value: 'signup',
			onChange: vi.fn()
		});

		const described = page.getByLabelText('Sarah Whitfield').element().getAttribute('aria-describedby');
		const hint = container.querySelector(`#${described}`);
		expect(hint?.textContent).toBe('Added Mar 4, 2026Keeps this record.');
		const [first, second] = [...(hint?.children ?? [])];
		expect(second!.getBoundingClientRect().top).toBeGreaterThan(first!.getBoundingClientRect().top);
	});

	/*
	 * GOV.UK's conditional reveal (#2043, #2035): what an answer asks next
	 * is on the page only while that answer is the chosen one, and it
	 * comes straight after its own option, before the next one.
	 */
	it('draws an option’s conditional only while that option is chosen, right under it', async () => {
		const conditional = createRawSnippet(() => ({ render: () => '<p>Why are you refusing this?</p>' }));
		const conditionalOptions = [
			{ value: 'signup', label: 'Approve' },
			{ value: 'login', label: 'Refuse', conditional },
			{ value: 'other', label: 'Ask again later' }
		];
		const { rerender } = await render(RadioGroup<string>, {
			legend: 'Do you approve this work?',
			options: conditionalOptions,
			value: undefined as string | undefined,
			onChange: vi.fn()
		});

		await expect.element(page.getByText('Why are you refusing this?')).not.toBeInTheDocument();

		await rerender({ value: 'login' });

		const revealed = page.getByText('Why are you refusing this?');
		await expect.element(revealed).toBeVisible();
		const position = (other: string) =>
			page.getByLabelText(other).element().compareDocumentPosition(revealed.element());
		expect(position('Refuse') & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(position('Ask again later') & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();

		await rerender({ value: 'signup' });

		await expect.element(page.getByText('Why are you refusing this?')).not.toBeInTheDocument();
	});

	/*
	 * GOV.UK asks for a refusal twice -- in the summary at the top, and
	 * again against the control -- because a reader who has scrolled past
	 * the summary has nothing left to act on.
	 */
	it('prints a refusal against the group and joins it to the fieldset', async () => {
		const { container } = await render(RadioGroup<Mode>, {
			legend: 'Mode',
			name: 'mode',
			options: [
				{ value: 'signup' as Mode, label: 'Sign up' },
				{ value: 'login' as Mode, label: 'Sign in' }
			],
			value: '' as Mode,
			onChange: vi.fn(),
			error: 'Select whether you are signing up or signing in'
		});

		await expect.element(page.getByRole('alert')).toHaveTextContent('Select whether you are signing up or signing in');
		const fieldset = container.querySelector('fieldset')!;
		expect(container.querySelector(`#${fieldset.getAttribute('aria-describedby')}`)?.textContent).toBe(
			'Select whether you are signing up or signing in'
		);
	});

	// #1590: a question can open with nothing selected, and carry a hint
	// of its own under the legend that the fieldset is described by.
	it('selects nothing when the value is undefined, and describes the group by its hint and its refusal', async () => {
		await render(RadioGroup<Mode>, {
			legend: 'Mode',
			hint: 'You answer this one time.',
			name: 'mode',
			options,
			value: undefined,
			onChange: vi.fn(),
			error: 'Select a mode'
		});

		await expect.element(page.getByLabelText("I'm new here -- create an account")).not.toBeChecked();
		await expect.element(page.getByLabelText('I already have an account -- sign in')).not.toBeChecked();
		await expect.element(page.getByText('You answer this one time.')).toBeVisible();
		await expect
			.element(page.getByRole('group', { name: 'Mode' }))
			.toHaveAttribute('aria-describedby', 'mode-hint mode-error');
	});

	/*
	 * A legend-less group has no <fieldset> to be described by, so the
	 * refusal has to carry itself -- role="alert" announces it either way.
	 */
	it('still announces a refusal when the Template owns the legend', async () => {
		await render(RadioGroup<Mode>, {
			options: [
				{ value: 'signup' as Mode, label: 'Sign up' },
				{ value: 'login' as Mode, label: 'Sign in' }
			],
			value: '' as Mode,
			onChange: vi.fn(),
			error: 'Choose one'
		});

		await expect.element(page.getByRole('alert')).toHaveTextContent('Choose one');
	});

	/*
	 * Regression, #1596: an option was a `cluster-l`, which is flex-wrap,
	 * so a label that could not share a line with its radio dropped whole
	 * onto the next line -- a bare radio, then a name with no control
	 * beside it. Found by looking at the Start work form's fourteen-Doula
	 * roster at 320px (ADR-0024): "Marguerite Throckmorton-Balasubramanian"
	 * sat under a radio that read as belonging to nobody. The same defect
	 * `LabeledField` had in #510, and asserted the same way: on the
	 * label's own top edge, because the label staying beside its control
	 * is the thing that was broken. The continuum sweep cannot see it --
	 * a dropped label makes the row narrower, not wider.
	 */
	it('keeps a long label beside its radio instead of dropping it to its own line, at 320px', async () => {
		await page.viewport(320, 600);
		const longName = 'Marguerite Throckmorton-Balasubramanian';
		await render(RadioGroup<string>, {
			legend: 'Who is the Doula?',
			options: [
				{ value: 'staff-1', label: 'Jo Li' },
				{ value: 'staff-2', label: longName }
			],
			value: '',
			onChange: vi.fn()
		});

		const radio = page.getByLabelText(longName).element();
		const label = page.getByText(longName).element();

		expect(label.getBoundingClientRect().top).toBeLessThan(radio.getBoundingClientRect().bottom);
		// And it wraps inside its own column rather than pushing past the edge.
		expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(320);
	});
});

const shortAnswers = [
	{ value: 'check', label: 'Check' },
	{ value: 'cash', label: 'Cash' },
	{ value: 'transfer', label: 'Bank transfer' }
] as const;

function rowOf(label: string) {
	return page.getByRole('radio', { name: label }).element().getBoundingClientRect();
}

describe('RadioGroup.svelte, one joined box (#3670)', () => {
	it('puts short answers in a row, each part a full target tall', async () => {
		await page.viewport(1280, 800);
		await render(RadioGroup<(typeof shortAnswers)[number]['value']>, { legend: 'Method', options: shortAnswers, value: 'cash', onChange: vi.fn() });

		const parts = shortAnswers.map((answer) => rowOf(answer.label));
		expect(new Set(parts.map((part) => part.top)).size).toBe(1);
		for (const part of parts) expect(part.height).toBeGreaterThanOrEqual(43);
	});

	it('stacks answers that carry a description, one under the next', async () => {
		await page.viewport(1280, 800);
		const described = [
			{ value: 'a', label: 'Medicaid', description: 'Paid by the state' },
			{ value: 'b', label: 'TRICARE' }
		] as const;
		await render(RadioGroup<'a' | 'b'>, { legend: 'Who pays', options: described, value: 'a', onChange: vi.fn() });

		expect(rowOf('TRICARE').top).toBeGreaterThan(rowOf('Medicaid').top);
		await expect.element(page.getByText('Paid by the state')).toBeVisible();
	});

	it('wraps a row that does not fit inside the box, at 320px', async () => {
		await page.viewport(320, 800);
		await render(RadioGroup<(typeof shortAnswers)[number]['value']>, { legend: 'Method', options: shortAnswers, value: 'cash', onChange: vi.fn(), isInline: true });

		const group = page.getByRole('group', { name: 'Method' }).element();
		for (const answer of shortAnswers) expect(rowOf(answer.label).right).toBeLessThanOrEqual(group.getBoundingClientRect().right);
	});

	it('moves with the arrow keys and reports the answer, as a native radio does', async () => {
		await page.viewport(1280, 800);
		const onChange = vi.fn();
		await render(RadioGroup<(typeof shortAnswers)[number]['value']>, { legend: 'Method', options: shortAnswers, value: 'check', onChange });

		page.getByRole('radio', { name: 'Check' }).element().focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(onChange).toHaveBeenCalledWith('cash');
	});

	it('puts the pressed radio back where the caller keeps the old answer', async () => {
		await page.viewport(1280, 800);
		const onChange = vi.fn();
		await render(RadioGroup<(typeof shortAnswers)[number]['value']>, { legend: 'Method', options: shortAnswers, value: 'check', onChange });

		await page.getByRole('radio', { name: 'Cash' }).click();

		expect(onChange).toHaveBeenCalledWith('cash');
		await expect.element(page.getByRole('radio', { name: 'Check' })).toBeChecked();
		await expect.element(page.getByRole('radio', { name: 'Cash' })).not.toBeChecked();
	});

	it('keeps an answer that is not on offer focusable and announced as disabled, and pressing it changes nothing', async () => {
		await page.viewport(1280, 800);
		const onChange = vi.fn();
		const answers = [
			{ value: 'birth', label: 'Birth', isDisabled: true, description: 'Not offered once an outcome is recorded.' },
			{ value: 'postpartum', label: 'Postpartum' }
		] as const;
		await render(RadioGroup<'birth' | 'postpartum'>, { legend: 'Kind', options: answers, value: 'postpartum', onChange });

		const birth = page.getByRole('radio', { name: 'Birth' });
		await expect.element(birth).toHaveAttribute('aria-disabled', 'true');
		await expect.element(birth).toHaveAccessibleDescription('Not offered once an outcome is recorded.');
		birth.element().focus();
		await expect.element(birth).toHaveFocus();
		await birth.click({ force: true });

		expect(onChange).not.toHaveBeenCalled();
		await expect.element(page.getByRole('radio', { name: 'Postpartum' })).toBeChecked();
	});

	it('draws the chosen part with a ring that is not only a color', async () => {
		await page.viewport(1280, 800);
		await render(RadioGroup<(typeof shortAnswers)[number]['value']>, { legend: 'Method', options: shortAnswers, value: 'cash', onChange: vi.fn() });

		const chosen = getComputedStyle(page.getByRole('radio', { name: 'Cash' }).element().closest('.part')!);
		const other = getComputedStyle(page.getByRole('radio', { name: 'Check' }).element().closest('.part')!);
		expect(chosen.boxShadow).not.toBe('none');
		expect(other.boxShadow).toBe('none');
	});

	it('draws a conditional under its answer, inside the box', async () => {
		await page.viewport(1280, 800);
		const reason = createRawSnippet(() => ({ render: () => '<input aria-label="Why" />' }));
		await render(RadioGroup<'yes' | 'no'>, {
			legend: 'Approve',
			options: [
				{ value: 'yes', label: 'Yes' },
				{ value: 'no', label: 'No', conditional: reason }
			],
			value: 'no',
			onChange: vi.fn()
		});

		const box = page.getByRole('group', { name: 'Approve' }).element();
		const field = page.getByLabelText('Why').element().getBoundingClientRect();
		expect(field.top).toBeGreaterThan(rowOf('No').top);
		expect(field.bottom).toBeLessThanOrEqual(box.getBoundingClientRect().bottom);
	});
});
