import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import unicorn from 'eslint-plugin-unicorn';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import { everyRestriction } from '../app/eslint.restrictions.js';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	unicorn.configs.recommended,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off',
			// Matches app/eslint.config.js: camelCase for modules, kebab-case for
			// most files, PascalCase for Svelte components.
			'unicorn/filename-case': ['error', { cases: { camelCase: true, pascalCase: true, kebabCase: true } }]
		}
	},
	{
		// Matches app/eslint.config.js: no double cast.
		files: ['**/*.{ts,js,svelte}'],
		rules: {
			'no-restricted-syntax': [
				'error',
				{
					selector: 'TSAsExpression[expression.type="TSAsExpression"]',
					message: 'No double cast (`as unknown as`): narrow with a type guard or fix the type.'
				}
			]
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		},
		rules: {
			// Svelte 5 runes mutate top-level $state from onMount/event handlers by design -- same override app/ carries.
			'unicorn/no-top-level-assignment-in-function': 'off'
		}
	},
	{
		// SvelteKit route filenames (+page.svelte, +layout.svelte, [param]/) are framework-mandated.
		files: ['src/routes/**'],
		rules: {
			'unicorn/filename-case': 'off'
		}
	},
	{
		// Matches app/eslint.config.js (#3578): ops owns no atom, so every raw control, field, heading and table is reached through app/'s shared pieces ($ui).
		files: ['**/*.svelte'],
		rules: { 'svelte/no-restricted-html-elements': ['error', ...everyRestriction] }
	}
);
