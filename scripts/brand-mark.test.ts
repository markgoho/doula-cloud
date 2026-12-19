/**
 * The mark has one source: docs/marketing/brand.md and the reference
 * drawings beside it in docs/marketing/brand/ (#1000, #1486).
 *
 * An SVG served as an icon is rendered outside the document, so it can
 * import nothing and each served copy is a real second file. This is the
 * one place that can see all of them -- app/, site/ and docs/ -- so it is
 * what keeps a copy from becoming a second drawing.
 */

import { describe, expect, test } from 'bun:test';

const repoRoot = `${import.meta.dir}/..`;
const BRAND_SHEET = 'docs/marketing/brand.md';
const BRAND_DRAWINGS = 'docs/marketing/brand/';

function read(file: string): Promise<string> {
  return Bun.file(`${repoRoot}/${file}`).text();
}

describe('the icon in a square slot', () => {
  // The browser tab of the app, the app's installed icon (the manifest's
  // `icons` entry), and the browser tab of the marketing site.
  const served = [
    'app/src/lib/assets/favicon.svg',
    'app/static/icon.svg',
    'site/static/favicon.svg',
  ];

  test.each(served)('%s is the icon tile, byte for byte', async (file) => {
    expect(await read(file)).toBe(await read(`${BRAND_DRAWINGS}icon.svg`));
  });
});

async function filesThatHold(needle: string): Promise<string[]> {
  const grep = Bun.spawn(['git', 'grep', '-l', '--untracked', '-F', needle], {
    cwd: repoRoot,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr] = await Promise.all([
    new Response(grep.stdout).text(),
    new Response(grep.stderr).text(),
  ]);
  if ((await grep.exited) !== 0) {
    throw new Error(`git grep for ${needle} found nothing: ${stderr}`);
  }
  return stdout.split('\n').filter(Boolean);
}

describe('the path data of the mark', () => {
  // The outer line and the inner arch, as the reference drawings write
  // them. A file that holds one of them holds a copy of the mark.
  const strokes = ['137.97-44 44 44 0 0 1 44.03 44', 'a32 32 0 0 1 64 0'];

  test('is copied only into a file that names the brand sheet as its source', async () => {
    const held = await Promise.all(
      strokes.map((stroke) => filesThatHold(stroke))
    );
    const holders = new Set(held.flat());
    const copies = [...holders].filter(
      (file) => !file.startsWith(BRAND_DRAWINGS)
    );

    // A sweep that finds nothing proves nothing.
    expect(copies.length).toBeGreaterThan(0);

    const unsourced: string[] = [];
    for (const file of copies) {
      const text = await read(file);
      if (!text.includes(BRAND_SHEET)) unsourced.push(file);
    }
    expect(unsourced).toEqual([]);
  });
});
