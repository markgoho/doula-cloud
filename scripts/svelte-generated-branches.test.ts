/**
 * The rules that tell a branch the Svelte compiler wrote from one the
 * source wrote, on the shapes found in app/ and ops/ coverage.
 */

import { describe, expect, test } from 'bun:test';
import { mkdtemp } from 'node:fs/promises'; // node-import:ignore: mkdtemp; Bun has no temp-dir API
import { tmpdir } from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import {
  dropCompilerBranches,
  isCompilerBranch,
  sourceTextAt,
  withoutSvelteCompilerBranches,
} from './svelte-generated-branches';

const at = (line: number, start: number, end: number | null = null) => ({
  start: { line, column: start },
  end: { line, column: end },
});

describe('sourceTextAt', () => {
  test('reads a range on one line', () => {
    expect(sourceTextAt(['<title>{text}</title>'], at(1, 8, 12))).toBe('text');
  });

  test('reads a range across lines, to the end of the last one when it has no end column', () => {
    const lines = ['{#if a &&', '  b}'];
    expect(
      sourceTextAt(lines, {
        start: { line: 1, column: 5 },
        end: { line: 2, column: null },
      })
    ).toBe('a &&\n  b}');
  });

  test('reads a missing line as empty', () => {
    expect(sourceTextAt([], at(3, 0, 4))).toBe('');
  });
});

describe('isCompilerBranch', () => {
  test('a logical expression with no operator in the source is the compiler’s `?? ""`', () => {
    expect(
      isCompilerBranch('binary-expr', ['<title>{text}</title>'], at(1, 8, 12))
    ).toBe(true);
  });

  test('a logical expression the source writes is ours', () => {
    expect(
      isCompilerBranch('binary-expr', ['{name ?? "Guest"}'], at(1, 1, 16))
    ).toBe(false);
  });

  test('a snippet parameter is the compiler’s default argument', () => {
    expect(
      isCompilerBranch(
        'default-arg',
        ['{#snippet cell(row: Row)}'],
        at(1, 15, 23)
      )
    ).toBe(true);
  });

  test('a default argument the source writes is ours', () => {
    expect(
      isCompilerBranch(
        'default-arg',
        ["function f(lastName = '') {}"],
        at(1, 11, 24)
      )
    ).toBe(false);
  });

  test('the change check on a select’s value is the compiler’s if', () => {
    expect(
      isCompilerBranch('if', ['<select value={read.month}>'], at(1, 15, 25))
    ).toBe(true);
  });

  test('a script if is ours', () => {
    expect(isCompilerBranch('if', ['\tif (open) close();'], at(1, 1, 19))).toBe(
      false
    );
  });

  test('an {#if} and an {:else if} are ours, mapped to the end of their condition', () => {
    expect(isCompilerBranch('if', ['{#if loading}'], at(1, 12, 13))).toBe(
      false
    );
    expect(
      isCompilerBranch('if', ["{:else if kind === 'link'}"], at(1, 19, 26))
    ).toBe(false);
  });

  test('an {#if} whose condition spans lines is ours', () => {
    expect(isCompilerBranch('if', ['{#if a &&', '  b}'], at(2, 3, 4))).toBe(
      false
    );
  });

  test('an {#if} tag already closed earlier on the line does not make a later if ours', () => {
    expect(
      isCompilerBranch('if', ['{#if a}<option value={x}>'], at(1, 22, 23))
    ).toBe(true);
  });

  test('another kind of branch is ours', () => {
    expect(isCompilerBranch('cond-expr', ['{a ? b : c}'], at(1, 1, 10))).toBe(
      false
    );
  });
});

describe('dropCompilerBranches', () => {
  test('drops the compiler’s branches from every map and keeps the source’s', () => {
    const data = {
      branchMap: {
        '0': { type: 'binary-expr', loc: at(1, 8, 12) },
        '1': { type: 'if', loc: at(2, 1, 9) },
      },
      b: { '0': [3, 0], '1': [2, 1] },
      bT: { '0': [3, 0], '1': [2, 1] },
    };

    expect(
      dropCompilerBranches(data, '<title>{text}</title>\n\tif (open) close();')
    ).toBe(1);
    expect(Object.keys(data.branchMap)).toEqual(['1']);
    expect(Object.keys(data.b)).toEqual(['1']);
    expect(Object.keys(data.bT)).toEqual(['1']);
  });

  test('works on coverage with no bT', () => {
    const b: Record<string, number[]> = { '0': [1, 0] };
    const data = {
      branchMap: { '0': { type: 'binary-expr', loc: at(1, 8, 12) } },
      b,
    };

    expect(dropCompilerBranches(data, '<title>{text}</title>')).toBe(1);
    expect(data.b).toEqual({});
  });
});

/**
 * A stand-in for the members a test of generateCoverage alone never calls.
 */
const unused = {
  createCoverageMap: () => fakeMap([]),
  generateReports: async () => {},
  getUntestedFiles: async () => [],
  mergeReports: async () => {},
  reportThresholds: async () => {},
};

function fakeMap(names: string[]) {
  const files = new Set(names);
  return {
    files: () => [...files],
    merge: (other: unknown) => {
      for (const file of (other as { files(): string[] }).files())
        files.add(file);
    },
    fileCoverageFor: () => ({ data: { branchMap: {}, b: {} } }),
  };
}

describe('withoutSvelteCompilerBranches', () => {
  test('filters .svelte files after the provider generates coverage, and leaves other files and members alone', async () => {
    const directory = await mkdtemp(`${tmpdir()}/svelte-branches-`);
    const svelteFile = `${directory}/Title.svelte`;
    const tsFile = `${directory}/title.ts`;
    await Bun.write(svelteFile, '<title>{text}</title>');
    await Bun.write(tsFile, 'export const t = text ?? "";');
    const coverage: Record<
      string,
      {
        data: {
          branchMap: Record<
            string,
            { type: string; loc: ReturnType<typeof at> }
          >;
          b: Record<string, number[]>;
        };
      }
    > = {
      [svelteFile]: {
        data: {
          branchMap: { '0': { type: 'binary-expr', loc: at(1, 8, 12) } },
          b: { '0': [1, 0] },
        },
      },
      [tsFile]: {
        data: {
          branchMap: { '0': { type: 'binary-expr', loc: at(1, 8, 12) } },
          b: { '0': [1, 0] },
        },
      },
    };
    const coverageMap = {
      files: () => Object.keys(coverage),
      merge: () => {},
      fileCoverageFor: (file: string) => coverage[file]!,
    };
    const provider = {
      ...unused,
      generateCoverage: async (_options: { allTestsRun?: boolean }) =>
        coverageMap,
    };
    const module = { getProvider: () => provider, takeCoverage: () => 'kept' };

    const wrapped = withoutSvelteCompilerBranches(module);
    const wrappedProvider = await wrapped.getProvider();
    const result = await wrappedProvider.generateCoverage({
      allTestsRun: true,
    });

    expect(wrapped.takeCoverage()).toBe('kept');
    expect(result).toBe(coverageMap);
    expect(coverage[svelteFile]!.data.b).toEqual({});
    expect(coverage[tsFile]!.data.b).toEqual({ '0': [1, 0] });
  });
});

describe('coverage over CI shards (#4091)', () => {
  const ON_DISK = ['one.ts', 'two.ts', 'untested.ts'];

  function fakeProvider(tested: string[], shard?: object) {
    const reported: string[][] = [];
    const judged: string[][] = [];
    const provider = {
      ctx: { config: { shard } },
      createCoverageMap: () => fakeMap([]),
      getUntestedFiles: async (covered: string[]) =>
        ON_DISK.filter((file) => !covered.includes(file)),
      async generateCoverage({ allTestsRun }: { allTestsRun?: boolean }) {
        const map = fakeMap(tested);
        if (!allTestsRun) return map;
        const untested = await provider.getUntestedFiles(map.files());
        map.merge(fakeMap(untested));
        return map;
      },
      async generateReports(map: { files(): string[] }) {
        reported.push(map.files());
      },
      mergeReports: async (_maps: unknown[]) => {},
      async reportThresholds(map: { files(): string[] }) {
        judged.push(map.files());
      },
    };
    const wrapped = withoutSvelteCompilerBranches({
      getProvider: () => provider,
    });
    return { provider: wrapped.getProvider(), reported, judged };
  }

  test('a shard adds no file it did not load, and judges no threshold', async () => {
    const shard = fakeProvider(['one.ts'], { index: 1, count: 2 });
    const provider = await shard.provider;
    const map = await provider.generateCoverage({ allTestsRun: true });
    await provider.reportThresholds(map);

    expect(map.files()).toEqual(['one.ts']);
    expect(shard.judged).toEqual([]);
  });

  test('a whole run still adds every untested file and judges it', async () => {
    const whole = fakeProvider(['one.ts']);
    const provider = await whole.provider;
    const map = await provider.generateCoverage({ allTestsRun: true });
    await provider.reportThresholds(map);

    expect(map.files()).toEqual(['one.ts', 'two.ts', 'untested.ts']);
    expect(whole.judged).toHaveLength(1);
  });

  test('the merge adds the file no shard loaded, once', async () => {
    const merge = fakeProvider([]);
    const provider = await merge.provider;
    await provider.mergeReports([fakeMap(['one.ts']), fakeMap(['two.ts'])]);

    expect(merge.reported).toEqual([['one.ts', 'two.ts', 'untested.ts']]);
  });
});
