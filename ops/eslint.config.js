import path from 'node:path';
import stylistic from '@stylistic/eslint-plugin';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import { everyRestriction } from '../app/eslint.restrictions.js';
import { directivePlugins } from '../app/eslint.directive-plugins.js';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

/*
 * The second of ops/'s two lint passes (#3779, docs/testing/gates.md).
 * oxlint.config.ts holds every rule Bun can run on a script; this file holds
 * the svelte/* rules, which need ESLint's Svelte parser, the $ui
 * restrictions, and the two rules that also read a template's expressions.
 * Same shape as app/eslint.config.js.
 */
export default defineConfig(
	includeIgnoreFile(gitignorePath),
	svelte.configs.recommended,
	directivePlugins,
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
		// Matches app/eslint.config.js (#3578): ops owns no atom, so every raw control, field, heading and table is reached through app/'s shared pieces ($ui).
		files: ['**/*.svelte'],
		rules: { 'svelte/no-restricted-html-elements': ['error', ...everyRestriction] }
	},
	{
		files: ['**/*.svelte'],
		rules: {
			'svelte/no-top-level-browser-globals': 'error',
			'svelte/no-add-event-listener': 'error',
			'svelte/no-unused-class-name': [
				'error',
				{
					allowedClassNames: [
						// Defined in app/src/lib/styles/primitives.css and base.css: the rule reads only a component's own <style>.
						'prose-list',
						// routes/+layout.svelte styles these through :global() for every page it holds.
						'sub',
						'rows'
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
	}
);
