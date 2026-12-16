/*
 * The raw elements every `.svelte` file reaches through a shared piece
 * (ADR-0018, ADR-0077), as `svelte/no-restricted-html-elements` entries.
 * app/, ops/ and site/ each import this file, so the three refuse the
 * same elements with the same words (#3578). An override is an
 * `eslint-disable-next-line` comment on the line, with its reason.
 */

export const controlRestrictions = [
	{
		elements: ['button'],
		message: 'Use the Button atom (#lib/components/atoms/Button.svelte) instead of a raw <button> element.'
	},
	{
		elements: ['a'],
		message: 'Use the Link atom (#lib/components/atoms/Link.svelte) instead of a raw <a> element.'
	},
	{
		elements: ['select'],
		message: 'Use the Select atom (#lib/components/atoms/Select.svelte) instead of a raw <select> element.'
	},
	{
		elements: ['textarea'],
		message: 'Use the Textarea atom (#lib/components/atoms/Textarea.svelte) instead of a raw <textarea> element.'
	},
	{
		elements: ['input'],
		message:
			'Use the TextInput atom (#lib/components/atoms/TextInput.svelte), the Checkbox atom, or the RadioGroup molecule instead of a raw <input> element. A file input has no atom -- disable this rule on that one line with a comment saying so (#492).'
	}
];

export const fieldRestrictions = [
	{
		elements: ['label'],
		message:
			'Use LabeledField (#lib/components/molecules/LabeledField.svelte) instead of a raw <label>: it joins the label, hint and error to the control. A new molecule that must own a raw <label> goes in `fieldOwners` in app/eslint.config.js.'
	},
	{
		elements: ['fieldset'],
		message:
			'Use a group molecule -- ChoiceGroup, CheckboxGroup, RadioGroup, DateFields, FilterBar -- or a Template (FormPage, QuestionPage) instead of a raw <fieldset>. A new group component that must own a raw <fieldset> goes in `fieldOwners` in app/eslint.config.js.'
	}
];

export const headingRestrictions = [
	{
		elements: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
		message:
			'Use the Heading atom (#lib/components/atoms/Heading.svelte) instead of a raw heading, so it is on the type scale (#2018). A heading that must take focus when it appears passes `focusOnAppearing`.'
	}
];

export const tableRestrictions = [
	{
		elements: ['table'],
		message:
			'Use the DataTable organism (#lib/components/organisms/DataTable.svelte) instead of a raw <table>: it draws the header, the numeric columns and the record view a narrow frame needs. A grid that is not a list of records (a calendar) disables this rule on that one line with a comment saying so.'
	}
];

export const everyRestriction = [
	...controlRestrictions,
	...fieldRestrictions,
	...headingRestrictions,
	...tableRestrictions
];
