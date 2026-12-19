export const IGNORE_MARKER = 'node-import:ignore';

export const BUN_GUIDANCE =
  'This file is run by Bun. Use a Bun API instead of a node: import -- Bun.write (which creates parent directories, so no mkdir), Bun.file, Bun.spawn, Bun.spawnSync, Bun.$, Bun.env, import.meta.dir.';

export type NodeImport = {
  line: number;
  specifier: string;
  reason: string | undefined;
};

const IMPORT_FORMS =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)(['"])(node:[^'"]+)\1/gm;

export function nodeImports(source: string): NodeImport[] {
  const lines = source.split('\n');
  return source
    .matchAll(IMPORT_FORMS)
    .map((match) => {
      const specifier = match[2] ?? '';
      const at = match.index + match[0].length - specifier.length - 1;
      const line = source.slice(0, at).split('\n').length;
      return {
        line,
        specifier,
        reason: ignoreReason(lines[line - 1] ?? ''),
      };
    })
    .toArray();
}

function ignoreReason(text: string): string | undefined {
  const at = text.indexOf(IGNORE_MARKER);
  if (at === -1) return undefined;
  return text
    .slice(at + IGNORE_MARKER.length)
    .replace(/^:/, '')
    .trim();
}
