import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import unicorn from 'eslint-plugin-unicorn';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import { controlRestrictions, fieldRestrictions, tableRestrictions } from '../app/eslint.restrictions.js';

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
		/*
		 * Matches app/eslint.config.js (#3578): site owns no atom, so a
		 * control, field or table is reached through app/'s shared pieces
		 * ($ui). Two groups stay out, each for a reason of the site's own:
		 * the Link atom adds "(opens in new tab)" to an outside link and a
		 * link in prose is a run of words, so using it would change words
		 * the site must not change; and every page's headings are set by the
		 * page's own prose and the Heading atom would move them onto the
		 * app's type scale.
		 */
		files: ['**/*.svelte'],
		rules: {
			'svelte/no-restricted-html-elements': [
				'error',
				...controlRestrictions.filter((restriction) => !restriction.elements.includes('a')),
				...fieldRestrictions,
				...tableRestrictions
			]
		}
	}
);
