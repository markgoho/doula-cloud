/**
 * Bun runs every TypeScript file under `scripts/` and `.claude/hooks/`, so a
 * `node:` import there is refused in favor of Bun's own APIs (#3354), as
 * app/'s ESLint config already refuses one in `app/scripts/` (#452).
 *
 * The fixtures build the specifier from pieces, so this file's own source
 * holds no import statement for the scan below to find.
 */
import { describe, expect, test } from 'bun:test';
import { BUN_GUIDANCE, IGNORE_MARKER, nodeImports } from './node-imports.ts';

const NODE = 'node:';

describe('nodeImports', () => {
  test('finds a default import and names its module and line', () => {
    const source = `const a = 1;\nimport fs from '${NODE}fs';\n`;
    expect(nodeImports(source)).toEqual([
      { line: 2, specifier: `${NODE}fs`, reason: undefined },
    ]);
  });

  test.each([
    ['a named import', `import { join } from "${NODE}path";`],
    ['a type-only import', `import type { Server } from '${NODE}net';`],
    ['a side-effect import', `import '${NODE}process';`],
    ['a re-export', `export { tmpdir } from '${NODE}os';`],
    ['a dynamic import', `const os = await import('${NODE}os');`],
    ['a require', `const cp = require('${NODE}child_process');`],
  ])('finds %s', (_, source) => {
    expect(nodeImports(source)).toHaveLength(1);
  });

  test('names the line the specifier is on in a multi-line import', () => {
    const source = `\nimport {\n  readFileSync,\n  writeFileSync,\n} from '${NODE}fs';\n`;
    expect(nodeImports(source).map((found) => found.line)).toEqual([5]);
  });

  test('ignores a specifier that is not an import', () => {
    const source = `const label = '${NODE}fs';\nconsole.log("${NODE}path");\n`;
    expect(nodeImports(source)).toEqual([]);
  });

  test('ignores an import of anything but a node: module', () => {
    expect(nodeImports(`import { $ } from 'bun';`)).toEqual([]);
  });

  test('reads the reason after the marker on the specifier line', () => {
    const source = `import os from '${NODE}os'; // ${IGNORE_MARKER}: Bun has no tmpdir\n`;
    expect(nodeImports(source)[0]?.reason).toBe('Bun has no tmpdir');
  });

  test('reads a marker with no reason as an empty reason', () => {
    const source = `import os from '${NODE}os'; // ${IGNORE_MARKER}\n`;
    expect(nodeImports(source)[0]?.reason).toBe('');
  });
});

const refusedImports = (name: string, source: string) =>
  nodeImports(source)
    .filter((found) => !found.reason)
    .map(
      (found) =>
        `${name}:${found.line} imports '${found.specifier}'` +
        (found.reason === '' ? ` with ${IGNORE_MARKER} but no reason` : '')
    );

describe('scripts/ and .claude/hooks/', () => {
  const root = `${import.meta.dir}/..`;
  const trees = ['scripts', '.claude/hooks'];

  test.each(trees)('%s has TypeScript for the scan to read', (tree) => {
    const files = [
      ...new Bun.Glob('**/*.ts').scanSync({
        cwd: `${root}/${tree}`,
        dot: true,
      }),
    ];
    expect(files.length).toBeGreaterThan(0);
  });

  test('import no node: module without a marker and a reason', async () => {
    const refused: string[] = [];
    for (const tree of trees) {
      const files = [
        ...new Bun.Glob('**/*.ts').scanSync({
          cwd: `${root}/${tree}`,
          dot: true,
        }),
      ];
      for (const file of files) {
        const source = await Bun.file(`${root}/${tree}/${file}`).text();
        refused.push(...refusedImports(`${tree}/${file}`, source));
      }
    }
    expect(
      refused,
      `${BUN_GUIDANCE} Where Bun has no equivalent, end the line with // ${IGNORE_MARKER}: <the call Bun lacks>.\n${refused.join('\n')}`
    ).toEqual([]);
  });
});
