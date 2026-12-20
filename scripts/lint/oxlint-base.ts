/*
 * The rule set both `bun lint` oxlint-style configs build (#3732, #3736):
 * app/oxlint.config.ts and scripts/lint/oxlint.config.ts. The presets come
 * in as arguments because a config resolves its packages from its own
 * node_modules.
 *
 * The rules are ESLint's and typescript-eslint's recommended and
 * eslint-plugin-unicorn's.
 *
 * Bun runs a unicorn rule natively when it has one that reports what the
 * installed plugin reports. Every other unicorn rule runs from the installed
 * plugin, under the name `unicorn-js`, because Bun keeps `unicorn` for its
 * own. A disable comment names the rule as it runs: `unicorn/no-null`, but
 * `unicorn-js/no-top-level-side-effects`. A rule not listed here runs from
 * the plugin, so a new one is never dropped.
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
  'throw-new-error',
]);

const unsafeRules = [
  'no-unsafe-assignment',
  'no-unsafe-member-access',
  'no-unsafe-call',
  'no-unsafe-return',
  'no-unsafe-argument',
].map((rule) => `typescript/${rule}`);

const bugRules = [
  'typescript/no-floating-promises',
  'typescript/await-thenable',
  'typescript/no-misused-promises',
  'typescript/switch-exhaustiveness-check',
  'typescript/no-base-to-string',
  'typescript/only-throw-error',
  'typescript/prefer-promise-reject-errors',
  'typescript/return-await',
  'typescript/no-deprecated',
  'typescript/no-unnecessary-condition',
  'typescript/unbound-method',
  'typescript/no-unnecessary-type-assertion',
  'typescript/prefer-nullish-coalescing',
  'typescript/prefer-optional-chain',
  'typescript/prefer-includes',
  'typescript/no-redundant-type-constituents',
  'no-promise-executor-return',
  'promise/always-return',
  'no-shadow',
  'no-loop-func',
  'no-unmodified-loop-condition',
  ...unsafeRules,
];

/*
 * Bun reads an import from a `.svelte` file as an error type, which the
 * no-unsafe-* rules treat as `any`. A spec that renders a component, or reads
 * a type or value from one, reports it everywhere it is used; the same
 * `any` makes strict-boolean-expressions report a mock's untyped result.
 */
export const svelteImportOverride = {
  files: ['**/*.svelte.spec.ts'],
  rules: Object.fromEntries(
    [...unsafeRules, 'typescript/strict-boolean-expressions'].map((rule) => [
      rule,
      'off',
    ])
  ),
};

export const testRules = Object.fromEntries(
  [
    'valid-expect',
    'expect-expect',
    'no-conditional-expect',
    'require-to-throw-message',
    'valid-title',
    'no-disabled-tests',
    'no-commented-out-tests',
  ].map((rule) => [`vitest/${rule}`, 'error'])
) as Rules;

export type Rules = Record<string, unknown>;

type Block = { files?: unknown; rules?: unknown };

export type Presets = {
  js: { configs: { recommended: { rules?: unknown } } };
  ts: { configs: { recommended: readonly Block[] } };
  unicorn: { configs: { recommended: { rules?: unknown } } };
  globals: { browser: Record<string, unknown>; node: Record<string, unknown> };
};

export const unicornName = (rule: string) =>
  nativeUnicorn.has(rule) ? `unicorn/${rule}` : `unicorn-js/${rule}`;

const merge = (blocks: readonly Block[]) =>
  Object.assign({}, ...blocks.map((block) => block.rules ?? {})) as Rules;

export function oxlintBase({ js, ts, unicorn, globals }: Presets) {
  const tsBlocks = ts.configs.recommended;
  const unicornRules = Object.fromEntries(
    Object.entries((unicorn.configs.recommended.rules ?? {}) as Rules).map(
      ([name, value]) => [unicornName(name.replace(/^unicorn\//, '')), value]
    )
  );

  return {
    plugins: ['eslint', 'typescript', 'unicorn', 'vitest', 'promise'],
    jsPlugins: [
      { name: 'unicorn-js', specifier: 'eslint-plugin-unicorn' },
      '@stylistic/eslint-plugin',
    ],
    categories: { correctness: 'off' },
    // The JavaScript rules read the globals from here; `env` does not reach them.
    globals: Object.fromEntries(
      Object.keys({ ...globals.browser, ...globals.node }).map((name) => [
        name,
        'readonly',
      ])
    ),
    rules: {
      ...(js.configs.recommended.rules as Rules),
      ...merge(tsBlocks.filter((block) => block.files === undefined)),
      ...unicornRules,
      // typescript-eslint recommends against no-undef in TypeScript: the compiler already does it.
      'no-undef': 'off',
      ...Object.fromEntries(bugRules.map((rule) => [rule, 'error'])),
      // A string is as absent as `undefined` when empty (the decision `prefer-nullish-coalescing` makes), and an optional flag is `false` when unset; a number still has to say whether 0 counts, and an object whether null does.
      'typescript/strict-boolean-expressions': [
        'error',
        {
          allowString: true,
          allowNullableString: true,
          allowNullableBoolean: true,
        },
      ],
      // An empty string is as absent as `undefined` for a label or a name, so `||` stays for a string; a number or a boolean still has to say so.
      'typescript/prefer-nullish-coalescing': [
        'error',
        { ignorePrimitives: { string: true } },
      ],
      // A `default` that names the fallback is the switch's answer for a member it does not list.
      'typescript/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
      // A `void promise.then(...)` is how a callback runs after a promise without being awaited.
      'promise/always-return': ['error', { ignoreLastCallback: true }],
      // camelCase, kebab-case and PascalCase (Svelte components) each have their directories.
      [unicornName('filename-case')]: [
        'error',
        { cases: { camelCase: true, pascalCase: true, kebabCase: true } },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSAsExpression[expression.type="TSAsExpression"]',
          message:
            'No double cast (`as unknown as`): narrow with a type guard or fix the type.',
        },
      ],
    } as Rules,
    tsFileRules: merge(tsBlocks.filter((block) => block.files !== undefined)),
  };
}
