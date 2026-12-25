import path from 'node:path';
import stylistic from '@stylistic/eslint-plugin';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import { controlRestrictions, fieldRestrictions, tableRestrictions } from '../app/eslint.restrictions.js';
import { directivePlugins } from '../app/eslint.directive-plugins.js';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

/*
 * The second of site/'s two lint passes (#3779, docs/testing/gates.md).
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
						'visually-hidden',
						'stack-l',
						'prose-list',
						// MarketingPage.svelte styles these through :global() for the page that fills them in.
						'first',
						'pitch',
						'bill',
						'lead',
						'start',
						// EntrySection.svelte.spec.ts selects its section by this class.
						'entry'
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
		// A graph places each mark from its own number, which no class can hold.
		files: ['src/routes/new-york-doula-medicaid-history/EnrolledGraph.svelte'],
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
	}
);
