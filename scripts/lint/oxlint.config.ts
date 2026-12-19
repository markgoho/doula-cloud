import js from '@eslint/js';
import globals from 'globals';
import ts from 'typescript-eslint';
import unicorn from 'eslint-plugin-unicorn';
import { oxlintBase, unicornName } from './oxlint-base.ts';

/*
 * The lint config for the repo's own tooling trees, `scripts/` and
 * `.claude/hooks/` (#3736, docs/testing/gates.md, "Tooling lint"): the same
 * rules as app/oxlint.config.ts, from scripts/lint/oxlint-base.ts. Quotes and
 * indentation are `bun fmt`'s here, not a rule, and `node:` imports are
 * scripts/node-imports.test.ts's, because it reads the node-import:ignore
 * marker a lint rule cannot.
 */
const { tsFileRules, rules, ...base } = oxlintBase({
  js,
  ts,
  unicorn,
  globals,
});

export default {
  ...base,
  rules: {
    ...rules,
    // A script exports what its *.test.ts imports.
    [unicornName('no-exports-in-scripts')]: 'off',
    // JSON, a hook's payload and git's output carry null; the specs assert on it.
    [unicornName('no-null')]: 'off',
    // A spec declares its fixture in a `let` that beforeEach assigns, the bun:test shape.
    [unicornName('no-top-level-assignment-in-function')]: 'off',
  },
  overrides: [
    { files: ['**/*.ts'], rules: tsFileRules },
    {
      // bun-types types `await expect(promise).rejects.toThrow()` as void.
      files: ['**/*.test.ts'],
      rules: { 'typescript/await-thenable': 'off' },
    },
  ],
};
