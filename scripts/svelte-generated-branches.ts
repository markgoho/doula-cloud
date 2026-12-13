/**
 * Drops the branches the Svelte compiler writes from istanbul coverage,
 * for app/ and ops/, whose specs mount .svelte components.
 *
 * Istanbul instruments a component after Svelte has compiled it, so it
 * counts branches the source never wrote: `{text}` compiles to
 * `text ?? ''`, a `{#snippet row(a, b)}` parameter to a default
 * argument, and `<select value={x}>` to an `if` that skips a write when
 * the value has not changed. No test can take those branches honestly.
 * A branch is the compiler's when the source it maps to has no operator
 * of its own: a logical expression with no `??`, `||` or `&&` in it, a
 * default argument with no `=`, or an `if` that is neither a script `if`
 * nor inside a `{#if}` or `{:else if}` tag. Every branch the source does
 * write stays, under the same 100% gate.
 */

interface Position {
  line: number;
  column: number | null;
}

interface Location {
  start: Position;
  end: Position;
}

interface FileCoverageData {
  branchMap: Record<string, { type: string; loc: Location }>;
  b: Record<string, number[]>;
  bT?: Record<string, number[]>;
}

interface CoverageMap {
  files(): string[];
  fileCoverageFor(file: string): { data: FileCoverageData };
}

interface Provider {
  generateCoverage(options: { allTestsRun?: boolean }): Promise<CoverageMap>;
}

interface ProviderModule {
  getProvider(): Provider | Promise<Provider>;
}

export function sourceTextAt(
  lines: readonly string[],
  location: Location
): string {
  const parts: string[] = [];
  for (let line = location.start.line; line <= location.end.line; line++) {
    const text = lines[line - 1] ?? '';
    const from =
      line === location.start.line ? (location.start.column ?? 0) : 0;
    const to =
      line === location.end.line
        ? (location.end.column ?? text.length)
        : text.length;
    parts.push(text.slice(from, to));
  }
  return parts.join('\n');
}

function isAuthoredIf(lines: readonly string[], location: Location): boolean {
  const line = lines[location.start.line - 1] ?? '';
  const column = location.start.column ?? 0;
  if (/^\s*if\b/.test(line.slice(column))) return true;
  const before = [
    ...lines.slice(0, location.start.line - 1),
    line.slice(0, column),
  ].join('\n');
  const openTag = before.slice(before.lastIndexOf('{'));
  return /^\{[#:](else\s+)?if\b/.test(openTag) && !openTag.includes('}');
}

export function isCompilerBranch(
  type: string,
  lines: readonly string[],
  location: Location
): boolean {
  if (type === 'binary-expr')
    return !/\?\?|\|\||&&/.test(sourceTextAt(lines, location));
  if (type === 'default-arg')
    return !sourceTextAt(lines, location).includes('=');
  if (type === 'if') return !isAuthoredIf(lines, location);
  return false;
}

export function dropCompilerBranches(
  data: FileCoverageData,
  source: string
): number {
  const lines = source.split('\n');
  let dropped = 0;
  for (const [id, branch] of Object.entries(data.branchMap)) {
    if (!isCompilerBranch(branch.type, lines, branch.loc)) continue;
    delete data.branchMap[id];
    delete data.b[id];
    if (data.bT) delete data.bT[id];
    dropped++;
  }
  return dropped;
}

export function withoutSvelteCompilerBranches<M extends ProviderModule>(
  module: M
): M {
  return {
    ...module,
    async getProvider() {
      const provider = await module.getProvider();
      const generateCoverage = provider.generateCoverage.bind(provider);
      provider.generateCoverage = async (options) => {
        const coverageMap = await generateCoverage(options);
        const { readFileSync } = await import('node:fs'); // node-import:ignore: runs inside Vitest's coverage provider for app/ and ops/, not as a Bun script
        for (const file of coverageMap.files()) {
          if (!file.endsWith('.svelte')) continue;
          dropCompilerBranches(
            coverageMap.fileCoverageFor(file).data,
            readFileSync(file, 'utf8')
          );
        }
        return coverageMap;
      };
      return provider;
    },
  };
}
