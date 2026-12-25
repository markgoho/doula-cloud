import js from '@eslint/js';
import globals from 'globals';
import ts from 'typescript-eslint';
import unicorn from 'eslint-plugin-unicorn';
import { oxlintBase, testRules, unicornName } from '../scripts/lint/oxlint-base.ts';

/*
 * The first of app/'s three lint passes (#3732, docs/testing/gates.md):
 * `bun lint` reads this file and lints every .ts and .js file, and the
 * <script> of every .svelte file, with Bun's own parser. eslint.config.js
 * is the second pass, the svelte/* rules, which need ESLint's Svelte
 * parser; eslint.typed.config.js is the third.
 *
 * The rules are scripts/lint/oxlint-base.ts's, shared with the repo root's
 * oxlint.config.ts (#3736); what follows is app/'s own.
 */
const { tsFileRules, rules, ...base } = oxlintBase({ js, ts, unicorn, globals });

export default {
	...base,
	ignorePatterns: ['oxlint.config.ts'],
	rules: {
		...rules,
		// #1232: app/ is single-quoted. Indentation is indent.usage.spec.ts's (docs/testing/gates.md, "Formatting").
		'@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }]
	},
	overrides: [
		{ files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'], rules: tsFileRules },
		{ files: ['**/*.spec.ts', '**/*.test.ts'], rules: testRules },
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
			// Production code imports nothing from test support (#4524); the block after it lets test support import its own.
			files: ['src/**'],
			rules: {
				'no-restricted-imports': [
					'error',
					{
						patterns: [
							{
								regex: String.raw`^#testing/|/testing/|/harness/|/[Tt]est[A-Z][^/]*$|(\.(fixture|testing|spec)|Fixture)(\.js|\.ts)?$`,
								message: 'This is test support, and this file ships. Move what both need into src/lib and import it from there.'
							}
						]
					}
				]
			}
		},
		{
			files: [
				'src/testing/**',
				'src/**/harness/**',
				'src/**/*.spec.ts',
				'src/**/*.fixture.ts',
				'src/**/*.testing.ts',
				'src/**/*Fixture.ts',
				'src/routes/practices/[[]practiceId[]]/doulaFilterReaders.ts',
				// The drag surface draws the route fixtures, in their layouts: that is its job.
				'src/routes/routeLayouts.ts',
				'src/routes/style-guide/drag-surface/**'
			],
			rules: { 'no-restricted-imports': 'off' }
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
			// Playwright registers a test per row in a loop, and each one reads the `seed` its beforeAll assigns.
			files: ['e2e/**'],
			rules: { 'no-loop-func': 'off' }
		},
		{
			// scripts/sync-icons.ts writes these from raw SVG markup, double quotes and all.
			files: ['src/lib/components/atoms/Icon/generated/**'],
			rules: { '@stylistic/quotes': 'off' }
		}
	]
};
