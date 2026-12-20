import js from '@eslint/js';
import globals from 'globals';
import ts from 'typescript-eslint';
import unicorn from 'eslint-plugin-unicorn';
import { oxlintBase, svelteImportOverride, testRules, unicornName } from '../scripts/lint/oxlint-base.ts';

/*
 * The first of site/'s two lint passes (#3779, docs/testing/gates.md): `bun
 * lint` reads this file and lints every .ts and .js file, and the <script>
 * of every .svelte file, with Bun's own parser. eslint.config.js is the
 * second pass, the svelte/* rules and the $ui restrictions. The rules are
 * scripts/lint/oxlint-base.ts's, the same ones app/ runs.
 */
const { tsFileRules, rules, ...base } = oxlintBase({ js, ts, unicorn, globals });

export default {
	...base,
	ignorePatterns: ['oxlint.config.ts'],
	rules: {
		...rules,
		'@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }]
	},
	overrides: [
		svelteImportOverride,
		{ files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'], rules: tsFileRules },
		{
			files: ['**/*.spec.ts', '**/*.test.ts'],
			rules: {
				...testRules,
				// siteFooter.expect.ts is the one assertion every page's spec shares for the footer.
				'vitest/expect-expect': ['error', { assertFunctionNames: ['expect', 'expectTheSiteFooter'] }]
			}
		},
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
			// Pirsch's `<script defer src>` in <svelte:head> reads as an empty script block.
			files: ['src/routes/+page.svelte'],
			rules: { [unicornName('no-empty-file')]: 'off' }
		},
		{
			// SvelteKit route file names (+page.svelte, [param]/) are the framework's.
			files: ['src/routes/**'],
			rules: { [unicornName('filename-case')]: 'off' }
		}
	]
};
