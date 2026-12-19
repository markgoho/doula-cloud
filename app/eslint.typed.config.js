import path from 'node:path';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import ts from 'typescript-eslint';
import { directivePlugins } from './eslint.directive-plugins.js';

/*
 * The third of app/'s three lint passes (#3732, docs/testing/gates.md):
 * svelte/no-unused-props, the one Svelte rule that needs type information
 * and does nothing without it. A props type can be imported from a .ts
 * file, so a change there can break a component nobody touched, and this
 * pass reads every component. Building the TypeScript program is most of
 * its minute, which is why CI runs it as its own job beside the app job.
 */
export default defineConfig(
	includeIgnoreFile(path.resolve(import.meta.dirname, '.gitignore')),
	svelte.configs.base,
	directivePlugins,
	{
		files: ['**/*.svelte'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		},
		linterOptions: { reportUnusedDisableDirectives: 'off' },
		rules: { 'svelte/no-unused-props': 'error' }
	}
);
