import js from '@eslint/js';
import globals from 'globals';
import ts from 'typescript-eslint';
import unicorn from 'eslint-plugin-unicorn';

/*
 * The first of app/'s three lint passes (#3732, docs/testing/gates.md):
 * `bun lint` reads this file and lints every .ts and .js file, and the
 * <script> of every .svelte file, with Bun's own parser. eslint.config.js
 * is the second pass, the svelte/* rules, which need ESLint's Svelte
 * parser; eslint.typed.config.js is the third.
 *
 * The rules are the presets eslint.config.js used to load: ESLint's and
 * typescript-eslint's recommended, and eslint-plugin-unicorn's.
 *
 * Bun runs a unicorn rule natively when it has one that reports what the
 * installed plugin reports on this codebase. Every other unicorn rule runs
 * from the installed plugin, under the name `unicorn-js`, because Bun
 * keeps `unicorn` for its own. A disable comment names the rule as it runs:
 * `unicorn/no-null`, but `unicorn-js/no-top-level-side-effects`. A rule
 * not listed here runs from the plugin, so a new one is never dropped.
 */
const nativeUnicorn = new Set([
	'catch-error-name',
	'consistent-assert',
	'consistent-date-clone',
	'consistent-empty-array-spread',
	'consistent-existence-index-check',
	'consistent-template-literal-escape',
	'empty-brace-spaces',
	'error-message',
	'explicit-length-check',
	'explicit-timer-delay',
	'filename-case',
	'import-style',
	'max-nested-calls',
	'new-for-builtins',
	'no-abusive-eslint-disable',
	'no-accessor-recursion',
	'no-anonymous-default-export',
	'no-array-fill-with-reference-type',
	'no-array-method-this-argument',
	'no-array-reduce',
	'no-array-reverse',
	'no-array-sort',
	'no-await-expression-member',
	'no-await-in-promise-methods',
	'no-confusing-array-with',
	'no-console-spaces',
	'no-document-cookie',
	'no-immediate-mutation',
	'no-instanceof-builtins',
	'no-invalid-fetch-options',
	'no-invalid-remove-event-listener',
	'no-lonely-if',
	'no-magic-array-flat-depth',
	'no-negated-condition',
	'no-negation-in-equality-check',
	'no-nested-ternary',
	'no-new-array',
	'no-new-buffer',
	'no-null',
	'no-object-as-default-parameter',
	'no-process-exit',
	'no-single-promise-in-promise-methods',
	'no-static-only-class',
	'no-thenable',
	'no-this-assignment',
	'no-typeof-undefined',
	'no-unnecessary-array-flat-depth',
	'no-unnecessary-array-splice-count',
	'no-unnecessary-await',
	'no-unnecessary-slice-end',
	'no-unreadable-iife',
	'no-useless-collection-argument',
	'no-useless-error-capture-stack-trace',
	'no-useless-fallback-in-spread',
	'no-useless-iterator-to-array',
	'no-useless-length-check',
	'no-useless-promise-resolve-reject',
	'no-useless-switch-case',
	'no-zero-fractions',
	'numeric-separators-style',
	'prefer-array-flat-map',
	'prefer-array-index-of',
	'prefer-array-some',
	'prefer-at',
	'prefer-bigint-literals',
	'prefer-blob-reading-methods',
	'prefer-class-fields',
	'prefer-classlist-toggle',
	'prefer-code-point',
	'prefer-date-now',
	'prefer-default-parameters',
	'prefer-dom-node-append',
	'prefer-dom-node-remove',
	'prefer-dom-node-text-content',
	'prefer-event-target',
	'prefer-export-from',
	'prefer-global-this',
	'prefer-includes',
	'prefer-keyboard-event-key',
	'prefer-logical-operator-over-ternary',
	'prefer-math-min-max',
	'prefer-math-trunc',
	'prefer-modern-dom-apis',
	'prefer-modern-math-apis',
	'prefer-module',
	'prefer-native-coercion-functions',
	'prefer-negative-index',
	'prefer-node-protocol',
	'prefer-number-coercion',
	'prefer-object-from-entries',
	'prefer-optional-catch-binding',
	'prefer-prototype-methods',
	'prefer-reflect-apply',
	'prefer-regexp-test',
	'prefer-response-static-json',
	'prefer-set-size',
	'prefer-single-call',
	'prefer-spread',
	'prefer-string-raw',
	'prefer-string-replace-all',
	'prefer-string-slice',
	'prefer-string-trim-start-end',
	'prefer-structured-clone',
	'prefer-type-error',
	'relative-url-style',
	'require-array-join-separator',
	'require-module-attributes',
	'require-number-to-fixed-digits-argument',
	'switch-case-braces',
	'switch-case-break-position',
	'text-encoding-identifier-case',
	'throw-new-error'
]);

type Rules = Record<string, unknown>;

const unicornName = (rule: string) => (nativeUnicorn.has(rule) ? `unicorn/${rule}` : `unicorn-js/${rule}`);

const unicornRules = (rules: Rules): Rules =>
	Object.fromEntries(Object.entries(rules).map(([name, value]) => [unicornName(name.replace(/^unicorn\//, '')), value]));

const tsBlocks = ts.configs.recommended;
const tsRecommended = Object.assign({}, ...tsBlocks.filter((block) => !block.files).map((block) => block.rules ?? {})) as Rules;
const tsFileRules = Object.assign({}, ...tsBlocks.filter((block) => block.files).map((block) => block.rules ?? {})) as Rules;

const readonlyGlobals = Object.fromEntries(
	Object.keys({ ...globals.browser, ...globals.node }).map((name) => [name, 'readonly'])
);

export default {
	plugins: ['eslint', 'typescript', 'unicorn'],
	jsPlugins: [{ name: 'unicorn-js', specifier: 'eslint-plugin-unicorn' }, '@stylistic/eslint-plugin'],
	categories: { correctness: 'off' },
	// The JavaScript rules read the globals from here; `env` does not reach them.
	globals: readonlyGlobals,
	ignorePatterns: ['oxlint.config.ts'],
	rules: {
		...js.configs.recommended.rules,
		...tsRecommended,
		...unicornRules(unicorn.configs.recommended.rules as Rules),
		// typescript-eslint recommends against no-undef in TypeScript: the compiler already does it.
		'no-undef': 'off',
		// camelCase, kebab-case and PascalCase (Svelte components) each have their directories.
		[unicornName('filename-case')]: ['error', { cases: { camelCase: true, pascalCase: true, kebabCase: true } }],
		'no-restricted-syntax': [
			'error',
			{
				selector: 'TSAsExpression[expression.type="TSAsExpression"]',
				message: 'No double cast (`as unknown as`): narrow with a type guard or fix the type.'
			}
		],
		// #1232: app/ is single-quoted. Indentation is indent.usage.spec.ts's (docs/testing/gates.md, "Formatting").
		'@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }]
	},
	overrides: [
		{ files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'], rules: tsFileRules },
		{
			files: ['**/*.svelte'],
			rules: {
				// The Svelte plugin's own setup for a component's script.
				'no-inner-declarations': 'off',
				'no-self-assign': 'off',
				// A top-level `$effect(...)` is how a component runs a side effect.
				[unicornName('no-top-level-side-effects')]: 'off',
				// It tells a Record from a dynamic lookup by its type, and a script here gets no types.
				[unicornName('no-computed-property-existence-check')]: 'off',
				// eslint.config.js runs these two over the whole component, template included.
				'no-restricted-syntax': 'off',
				'@stylistic/quotes': 'off'
			}
		},
		{
			// Svelte 5 runes mutate top-level `$state` from onMount and event handlers by design.
			files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
			rules: { [unicornName('no-top-level-assignment-in-function')]: 'off' }
		},
		{
			// SvelteKit route file names (+page.svelte, [param]/) are the framework's.
			files: ['src/routes/**'],
			rules: { [unicornName('filename-case')]: 'off' }
		},
		{
			/*
			 * scripts/ is the only source here that Bun runs, so the only source
			 * that must use Bun's APIs over Node's. Vitest workers, Playwright and
			 * Vite all run on Node, so specs, e2e and config files are outside it.
			 */
			files: ['scripts/**/*.ts'],
			rules: {
				'no-restricted-imports': [
					'error',
					{
						patterns: [
							{
								group: ['node:*'],
								message:
									'This file is run by Bun. Use a Bun API instead of a node: import -- Bun.write (which creates parent directories, so no mkdir), Bun.file, Bun.spawn, Bun.$. Specs, e2e and config files run on Node and are outside this rule.'
							}
						]
					}
				]
			}
		},
		{
			// scripts/sync-icons.ts writes these from raw SVG markup, double quotes and all.
			files: ['src/lib/components/atoms/Icon/generated/**'],
			rules: { '@stylistic/quotes': 'off' }
		}
	]
};
