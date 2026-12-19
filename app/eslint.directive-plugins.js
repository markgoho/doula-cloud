import unicorn from 'eslint-plugin-unicorn';
import ts from 'typescript-eslint';

/*
 * oxlint.config.ts runs these plugins' rules. eslint.config.js and
 * eslint.typed.config.js read the same components, and ESLint refuses a
 * disable comment that names a rule it has no definition for, so both
 * register the plugins under the names those comments use, with no rule on.
 */
export const directivePlugins = {
	plugins: { '@typescript-eslint': ts.plugin, unicorn, 'unicorn-js': unicorn }
};
