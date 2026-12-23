import path from 'node:path';
import stylistic from '@stylistic/eslint-plugin';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import {
	controlRestrictions,
	everyRestriction,
	fieldRestrictions,
	headingRestrictions,
	tableRestrictions
} from './eslint.restrictions.js';
import { directivePlugins } from './eslint.directive-plugins.js';

/*
 * The atoms and molecules that own a raw control element, and the
 * elements every other `.svelte` file must reach through them.
 */
const controlOwners = [
	'src/lib/components/atoms/Button.svelte',
	'src/lib/components/atoms/Link.svelte',
	// A door (#1645) is one anchor holding a name and a line, with the
	// name alone as its accessible name -- a shape `Link`'s one label
	// cannot draw. It is the second atom that owns a raw <a>.
	'src/lib/components/atoms/DoorLink.svelte',
	// A list row (ADR-0077) is one anchor holding a lead, a name, a status and an amount.
	'src/lib/components/molecules/ListRow.svelte',
	'src/lib/components/atoms/Select.svelte',
	'src/lib/components/atoms/Textarea.svelte',
	'src/lib/components/atoms/TextInput.svelte',
	'src/lib/components/atoms/Checkbox.svelte',
	'src/lib/components/molecules/RadioGroup.svelte'
];

// The molecules and Templates that own a raw <label> or <fieldset> (#2017).
const fieldOwners = [
	'src/lib/components/molecules/LabeledField.svelte',
	'src/lib/components/molecules/DateFields.svelte',
	'src/lib/components/molecules/CheckboxGroup.svelte',
	'src/lib/components/molecules/ChoiceGroup.svelte',
	'src/lib/components/molecules/RadioGroup.svelte',
	'src/lib/components/molecules/FilterBar.svelte',
	'src/lib/components/templates/QuestionPage.svelte',
	'src/lib/components/templates/FormPage.svelte'
];

// The organism that owns a raw <table> (#3578).
const tableOwners = ['src/lib/components/organisms/DataTable.svelte'];

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

/*
 * #2018: the type scale reaches a heading only through the `Heading` atom,
 * so a raw heading renders at the browser's own size. The two Templates
 * own a heading `Heading` cannot draw: `QuestionPage`'s <h1> sits inside a
 * <legend> or wraps a <label>, and `OverviewHub`'s is the `display` step
 * the atom deliberately does not offer. The style guide's and the demo's
 * own page chrome (a page title and one heading per state) is not product
 * UI, and every one of its pages would otherwise have to wrap its own
 * outline in the thing it is documenting; the scaffolded Vitest example is
 * not product UI either.
 */
const headingOwners = [
	'src/lib/components/atoms/Heading.svelte',
	'src/lib/components/templates/QuestionPage.svelte',
	'src/lib/components/templates/OverviewHub.svelte',
	'src/routes/style-guide/**',
	'src/routes/demo/**',
	'src/lib/vitest-examples/**'
];

/*
 * `svelte/no-restricted-html-elements` is one rule, and a later flat-config
 * block that matches a file replaces an earlier block's options for it
 * rather than adding to them. An `ignores` entry exempts a file from every
 * element in the block, and owning <label> is no reason for LabeledField to
 * hold a raw <button> (#2017). So every `.svelte` file gets every group
 * below, and each owner gets a block of its own holding every group it
 * does not own -- RadioGroup owns controls and fields but still answers to
 * headings, QuestionPage owns fields and headings but still answers to
 * controls. The owner patterns never overlap one another, so the order of
 * those blocks does not matter.
 */
const restrictionGroups = [
	{ owners: controlOwners, restrictions: controlRestrictions },
	{ owners: fieldOwners, restrictions: fieldRestrictions },
	{ owners: headingOwners, restrictions: headingRestrictions },
	{ owners: tableOwners, restrictions: tableRestrictions }
];

const ownerRestrictionBlocks = [...new Set(restrictionGroups.flatMap((group) => group.owners))].map(
	(pattern) => ({
		files: [pattern],
		rules: {
			'svelte/no-restricted-html-elements': [
				'error',
				...restrictionGroups
					.filter((group) => !group.owners.includes(pattern))
					.flatMap((group) => group.restrictions)
			]
		}
	})
);

/*
 * The second of app/'s three lint passes (#3732, docs/testing/gates.md).
 * oxlint.config.ts holds every rule Bun can run on a script; this file
 * holds the svelte/* rules, which need ESLint's Svelte parser, and the two
 * rules that also read a template's expressions. It runs without type
 * information: building a TypeScript program for 480 components is what
 * made app/'s lint take a minute. svelte/no-unused-props is the one rule
 * here that needs types, so it runs in eslint.typed.config.js instead.
 */
export default defineConfig(
	includeIgnoreFile(gitignorePath),
	svelte.configs.recommended,
	directivePlugins,
	// svelte/prefer-svelte-reactivity finds `new URL(...)` and the like through the global scope.
	{ languageOptions: { globals: { ...globals.browser, ...globals.node } } },
	{
		files: ['**/*.ts', '**/*.js'],
		languageOptions: { parser: ts.parser }
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		// A disable comment for an oxlint.config.ts rule is that pass's to judge.
		linterOptions: { reportUnusedDisableDirectives: 'off' },
		rules: { 'svelte/no-unused-props': 'off' }
	},
	{
		/*
		 * A style-guide page is mounted two ways. The router mounts it with
		 * the props it gives every page. The continuum check and the drag
		 * surface mount it as a plain component, with the props that select
		 * one of the states the page declares as `variants` (#1638,
		 * ADR-0025) -- `isEmpty`, `hasError`. Those are not props the router
		 * can supply, which is what this rule guards against everywhere
		 * else, so it is off for these pages and for no other route.
		 */
		files: ['src/routes/style-guide/*/+page.svelte'],
		rules: {
			'svelte/valid-prop-names-in-kit-pages': 'off'
		}
	},
	{
		// Every Svelte file: every restriction. The owners' own blocks
		// follow and replace this for them (see `restrictionGroups`).
		files: ['**/*.svelte'],
		rules: {
			'svelte/no-restricted-html-elements': ['error', ...everyRestriction]
		}
	},
	...ownerRestrictionBlocks,
	{
		files: ['**/*.svelte'],
		rules: {
			'svelte/no-top-level-browser-globals': 'error',
			'svelte/no-add-event-listener': 'error',
			'svelte/no-unused-class-name': [
				'error',
				{
					allowedClassNames: [
						// Defined in lib/styles/primitives.css, base.css: the rule reads only a component's own <style>.
						'visually-hidden',
						'stack-l',
						'prose-list',
						// A component spec and a layout spec select the panels by this class.
						'rp-panels',
						// A class made only of interpolations, `class="circle {tone} {size}"`, reads as an empty name.
						'/^$/'
					]
				}
			],
			'svelte/prefer-const': 'error',
			'svelte/shorthand-attribute': 'error',
			'svelte/no-inline-styles': 'error',
			'svelte/block-lang': ['error', { script: 'ts' }]
		}
	},
	{
		/*
		 * The rule flags every `style:` directive, including `style:--x={value}`,
		 * the way a prop or a measurement reaches CSS (ADR-0024), and has no option
		 * to allow it. These files hand CSS a value only the data holds: a
		 * control's width in characters, an anchor name, a bar's position or a
		 * span's share of a day, a person's hue. A style guide page and a harness
		 * set widths to exercise a component, not to style it. Everywhere else the
		 * rule stays on, so a static `style=` that bypasses the tokens still fails.
		 */
		files: [
			'src/lib/components/atoms/Select.svelte',
			'src/lib/components/atoms/TextInput.svelte',
			'src/lib/components/atoms/Textarea.svelte',
			'src/lib/components/atoms/harness/**',
			'src/lib/components/molecules/MenuButton.svelte',
			'src/lib/components/molecules/RecordFacts.svelte',
			'src/lib/components/organisms/DataTable.svelte',
			'src/lib/components/organisms/OnCallBar.svelte',
			'src/lib/components/organisms/StepRail.svelte',
			'src/routes/practices/*/on-call/OnCallScreen.svelte',
			'src/routes/style-guide/**'
		],
		rules: { 'svelte/no-inline-styles': 'off' }
	},
	{
		// A template's expressions as well as its script, which oxlint.config.ts covers for .ts and .js.
		files: ['**/*.svelte'],
		plugins: { '@stylistic': stylistic },
		rules: {
			'no-restricted-syntax': [
				'error',
				{
					selector: 'TSAsExpression[expression.type="TSAsExpression"]',
					message: 'No double cast (`as unknown as`): narrow with a type guard or fix the type.'
				}
			],
			'@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }]
		}
	},
	// PROTOTYPE (#3937, #3940): throwaway routes on a branch that never merges.
	{
		files: ['src/routes/prototype-*/**'],
		rules: {
			'svelte/no-restricted-html-elements': 'off',
			'svelte/no-unused-props': 'off',
			'svelte/no-inline-styles': 'off',
			'unicorn/consistent-boolean-name': 'off',
			'unicorn/no-nested-ternary': 'off',
			'unicorn/prefer-else-if': 'off'
		}
	}
);
