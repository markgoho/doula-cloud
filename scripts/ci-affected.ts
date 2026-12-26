#!/usr/bin/env bun
// Which of ci.yml's gated jobs a pull request can affect (#3355). Each job
// owns its own tree; a reference from one tree into another is found by
// scanning the tracked source when the classifier runs, so no list of
// cross-tree reads is kept by hand. Anything not recognized runs everything.

import { appendFileSync, readFileSync } from 'node:fs'; // node-import:ignore: appendFileSync (Bun has no append) and readFileSync in findEdges' synchronous read callback
import path from 'node:path'; // node-import:ignore: path.posix.dirname/join/normalize; Bun has no path API
import { runOrThrow } from '../.claude/hooks/run.ts';

export const JOBS = ['api', 'app', 'ops', 'seed', 'site'] as const;
export type Job = (typeof JOBS)[number];
export type Affected = Record<Job, boolean>;

const ALL: readonly Job[] = JOBS;

// Trees whose own jobs run on every pull request, or that no job in ci.yml
// builds, so a change in them affects a gated job only through a reference.
const UNGATED_TREES = [
  'docs/',
  'scripts/',
  '.claude/',
  '.impeccable/',
  '.github/',
  '.vscode/',
  '.out-of-scope/',
  'terraform/',
  'gcp-dashboard/',
];

const CLASSIFIER = [
  '.github/workflows/ci.yml',
  '.github/actions/',
  'scripts/ci-affected.ts',
];

const SEED = [
  'app/scripts/',
  'app/e2e/',
  'app/compose.e2e.yaml',
  'app/src/routes/typicalAgency',
];

// Written from api/'s Go types and checked by api's TestResponses_AreCurrent
// (ADR-0081), so a hand edit to it has to run api too.
const GENERATED_TYPES = 'app/src/lib/bff.generated.ts';

const SCANNED_TREES: Record<string, Job> = {
  'api/': 'api',
  'app/': 'app',
  'ops/': 'ops',
  'site/': 'site',
};

const SCANNED_EXTENSIONS = /\.(ts|js|mjs|cjs|svelte|go|json|yaml|yml|toml|sh)$/;
const CODE_EXTENSIONS = /\.(ts|js|mjs|cjs|svelte)$/;

export type Edge = { consumer: Job | 'all'; from: string; target: string };

const startsWithAny = (file: string, prefixes: readonly string[]) =>
  prefixes.some((prefix) => file.startsWith(prefix));

export function ownJobs(file: string): readonly Job[] {
  if (startsWithAny(file, CLASSIFIER)) return ALL;
  if (!file.includes('/')) return file.endsWith('.md') ? [] : ALL;
  if (file.startsWith('api/')) return ['api', 'app', 'ops', 'seed'];
  if (file.startsWith('ops/')) return ['ops'];
  if (file.startsWith('site/')) return ['site'];
  if (file === GENERATED_TYPES) return ['api', 'app'];
  if (file.startsWith('app/')) {
    const jobs: Job[] = ['app'];
    if (file === 'app/package.json' || file === 'app/bun.lock')
      jobs.push('ops', 'site');
    if (startsWithAny(file, SEED)) jobs.push('seed');
    return jobs;
  }
  if (startsWithAny(file, UNGATED_TREES)) return [];
  return ALL;
}

function treeOf(file: string): string | undefined {
  return Object.keys(SCANNED_TREES).find((tree) => file.startsWith(tree));
}

const LITERAL = /['"`]([^'"`\s]{3,300})['"`]/g;
const TOKEN = /([^\s'"`()=,;|&<>]{3,300})/g;

function withoutComments(file: string, text: string): string {
  if (/\.(ya?ml|sh|toml)$/.test(file))
    return text.replaceAll(/(^|\s)#.*$/gm, '$1');
  if (file.endsWith('.json')) return text;
  return text
    .replaceAll(/<!--[\s\S]*?-->/g, '')
    .replaceAll(/^\s*\/\*[\s\S]*?\*\//gm, '')
    .replaceAll(/^\s*\*.*$/gm, '')
    .replaceAll(/(^|\s)\/\/.*$/gm, '$1');
}

const JOINED = /['"]\.\.['"]\s*,\s*['"]([A-Za-z0-9_.-]+)['"]/g;

export function literalsIn(file: string, text: string): string[] {
  const source = withoutComments(file, text);
  const pattern = /\.(ya?ml|sh|toml)$/.test(file) ? TOKEN : LITERAL;
  return [
    ...source.matchAll(pattern).map(([, literal]) => literal ?? ''),
    ...source.matchAll(JOINED).map(([, name]) => `../${name}/`),
  ];
}

export type Tracked = { files: Set<string>; dirs: Set<string> };

export function tracked(files: readonly string[]): Tracked {
  const directories = new Set<string>();
  for (const file of files) {
    let directory = path.posix.dirname(file);
    while (directory !== '.' && !directories.has(directory + '/')) {
      directories.add(directory + '/');
      directory = path.posix.dirname(directory);
    }
  }
  return { files: new Set(files), dirs: directories };
}

function resolveLiteral(
  literal: string,
  from: string,
  root: string,
  repo: Tracked
) {
  const rooted = literal.replace(/^(\$\{?[A-Za-z_]+\}?|\}\})\//, '');
  const cut = rooted.search(/[*{$?]/);
  const raw = cut === -1 ? rooted : rooted.slice(0, cut);
  if (!raw.includes('/') || /^[a-z]+:/.test(raw) || raw.startsWith('/')) return;
  const candidates = [
    path.posix.join(path.posix.dirname(from), raw),
    path.posix.join(root, raw),
    path.posix.normalize(raw.replace(/^(\.\.\/)+/, '')),
  ];
  for (const candidate of candidates) {
    if (candidate.startsWith('..')) continue;
    const stem = candidate.replace(/\.js$/, '');
    const file = [
      candidate,
      `${stem}.ts`,
      `${stem}.svelte`,
      `${stem}/index.ts`,
    ].find((name) => repo.files.has(name));
    if (file) return file;
    const directory = candidate.endsWith('/') ? candidate : candidate + '/';
    if (repo.dirs.has(directory)) return directory;
  }
  return;
}

// The picture command in app/ reads Help's lists, and Help stands alone in the
// site, so what reaches it stops there and not at all of site/src/lib/.
const HELP = 'site/src/lib/help/';

// A code file reached by an import brings what it imports with it, so a
// reference to one widens to the directory three levels down (app/src/lib/,
// app/e2e/) that it is part of. Root scripts/ stays one file at a time: its
// files import nothing from each other but node built-ins.
function widen(target: string, from: string): string {
  if (
    !CODE_EXTENSIONS.test(from) ||
    target.endsWith('/') ||
    target.startsWith('scripts/')
  ) {
    return target;
  }
  if (!/\.(ts|js|mjs|cjs|svelte|css)$/.test(target)) return target;
  if (target.startsWith(HELP)) return HELP;
  const segments = target.split('/');
  if (segments.length < 3) return target;
  return (
    (segments.length >= 4
      ? segments.slice(0, 3).join('/')
      : path.posix.dirname(target)) + '/'
  );
}

const isTest = (file: string) => /\.(spec|test)\.[a-z]+$|_test\.go$/.test(file);

// `known` adds paths that are gone from the checkout, a pull request's
// deletions and the old side of its renames, so a read of one still
// resolves and still turns its reader on.
export function findEdges(
  repoFiles: readonly string[],
  read: (file: string) => string,
  alwaysRun: ReadonlySet<string>,
  known: readonly string[] = []
): Edge[] {
  const repo = tracked([...repoFiles, ...known]);
  const present = new Set(repoFiles);
  const edges: Edge[] = [];
  const seenBy = new Map<Job | 'all', Set<string>>();
  const queue: { consumer: Job | 'all'; target: string }[] = [];
  const add = (consumer: Job | 'all', from: string, found: string) => {
    const target = widen(found, from);
    const covered = ownJobs(target.endsWith('/') ? target + '_' : target);
    if (consumer !== 'all' && covered.includes(consumer)) return;
    if (consumer === 'all' && covered.length === ALL.length) return;
    const seen = seenBy.get(consumer) ?? new Set<string>();
    seenBy.set(consumer, seen);
    if (!seen.has(target)) edges.push({ consumer, from, target });
    seen.add(target);
    const isImported =
      CODE_EXTENSIONS.test(found) &&
      (CODE_EXTENSIONS.test(from) || /\.ya?ml$/.test(from));
    const key = `follow:${target}`;
    if (isImported && target !== HELP && !seen.has(key)) {
      seen.add(key);
      queue.push({ consumer, target });
    }
  };
  const scan = (
    from: string,
    text: string,
    consumer: Job | 'all',
    root: string,
    inside = ''
  ) => {
    for (const literal of literalsIn(from, text)) {
      const found = resolveLiteral(literal, from, root, repo);
      if (!found || (inside && found.startsWith(inside))) continue;
      add(consumer, from, found);
    }
  };
  // What a reader reaches through another tree's code it reaches too: the
  // files a reached directory or script imports, until nothing new is found.
  const follow = () => {
    while (queue.length > 0) {
      const { consumer, target } = queue.pop()!;
      const reached = target.endsWith('/')
        ? repoFiles.filter((file) => file.startsWith(target))
        : [target];
      const scannable = reached.filter(
        (file) =>
          CODE_EXTENSIONS.test(file) && !isTest(file) && present.has(file)
      );
      for (const file of scannable) {
        const root = treeOf(file) ?? path.posix.dirname(file);
        scan(
          file,
          read(file),
          consumer,
          root,
          target.endsWith('/') ? target : ''
        );
      }
    }
  };
  for (const from of repoFiles) {
    if (!SCANNED_EXTENSIONS.test(from) || alwaysRun.has(from)) continue;
    if (from === CI_WORKFLOW) {
      const blocks = ciJobBlocks(read(from));
      for (const [job, block] of blocks) {
        const consumer = CI_JOBS[job];
        if (consumer) scan(from, block, consumer, '');
      }
      continue;
    }
    const root = treeOf(from);
    const owner = root && SCANNED_TREES[root];
    if (root && owner) scan(from, read(from), owner, root);
    else if (from.startsWith('.github/actions/'))
      scan(from, read(from), 'all', path.posix.dirname(from));
  }
  follow();
  return edges;
}

const CI_WORKFLOW = '.github/workflows/ci.yml';

const CI_JOBS: Record<string, Job | undefined> = {
  api: 'api',
  'api-image': 'api',
  'api-lint': 'api',
  'api-test': 'api',
  app: 'app',
  'app-coverage': 'app',
  'app-e2e': 'app',
  'app-lint': 'app',
  'app-unit': 'app',
  ops: 'ops',
  seed: 'seed',
  site: 'site',
};

export function ciJobBlocks(ciYml: string): Map<string, string> {
  const jobs = ciYml.split(/^jobs:$/m, 2)[1] ?? '';
  const blocks = new Map<string, string>();
  const parts = jobs.split(/^ {2}([a-z][a-z0-9-]*):$/m);
  for (let index = 1; index < parts.length; index += 2) {
    blocks.set(parts[index] ?? '', parts[index + 1] ?? '');
  }
  return blocks;
}

export type Change = { file: string; previous?: string };

// What the daily run may change of Help. The check of Help's labels against
// the app's text runs only with a change here, so an app change that renames
// a button never fails on Help's words (#4665).
const HELP_CONTENT = `${HELP}content/`;

export function hasHelpChange(changes: readonly Change[]): boolean {
  return changes.some(({ file, previous }) =>
    [file, previous].some((changed) => changed?.startsWith(HELP_CONTENT))
  );
}

// What decides which Practice pages the bundle holds. A trunk run whose range
// has one starts practice-pages.yml once `migrate` is done (#4875).
const PAGES_INPUTS = [
  'api/db/migrations/',
  'scripts/sync-practice-pages.ts',
  '.github/workflows/practice-pages.yml',
];

export function hasPagesChange(changes: readonly Change[]): boolean {
  return changes.some(({ file, previous }) =>
    [file, previous].some(
      (changed) => changed !== undefined && startsWithAny(changed, PAGES_INPUTS)
    )
  );
}

export type Classification = { affected: Affected; reasons: string[] };

export function classify(
  changes: readonly Change[],
  edges: readonly Edge[]
): Classification {
  const affected = Object.fromEntries(
    JOBS.map((job) => [job, false])
  ) as Affected;
  const reasons: string[] = [];
  const mark = (jobs: readonly Job[], why: string) => {
    const fresh = jobs.filter((job) => affected[job] === false);
    for (const job of fresh) affected[job] = true;
    if (fresh.length > 0) reasons.push(`${fresh.join(', ')}: ${why}`);
  };
  for (const { file, previous } of changes) {
    const paths = previous ? [file, previous] : [file];
    for (const changed of paths) {
      mark(ownJobs(changed), changed);
      for (const edge of edges) {
        const hit = edge.target.endsWith('/')
          ? changed.startsWith(edge.target)
          : changed === edge.target;
        if (hit)
          mark(
            edge.consumer === 'all' ? ALL : [edge.consumer],
            `${changed}, read by ${edge.from}`
          );
      }
    }
  }
  return { affected, reasons };
}

export function alwaysRunSpecs(ciYml: string): Set<string> {
  const specsBlock = ciJobBlocks(ciYml).get('docs') ?? '';
  return new Set(
    specsBlock
      .matchAll(/^\s+(src\/\S+\.spec\.ts)$/gm)
      .map(([, spec]) => `app/${spec}`)
  );
}

export function parseChanges(tsv: string): Change[] {
  return tsv
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const [file = '', previous] = line.split('\t', 2);
      return previous ? { file, previous } : { file };
    });
}

if (import.meta.main) {
  const everything = process.env.RUN_EVERYTHING;
  const changes = everything ? [] : parseChanges(readFileSync(0, 'utf8'));
  const expected = Number(process.env.CHANGED_FILES);
  let result: Classification;
  let isPagesOn = true;
  if (everything) {
    result = {
      affected: Object.fromEntries(JOBS.map((job) => [job, true])) as Affected,
      reasons: [`${everything}; running everything`],
    };
  } else if (!Number.isSafeInteger(expected) || changes.length !== expected) {
    result = {
      affected: Object.fromEntries(JOBS.map((job) => [job, true])) as Affected,
      reasons: [
        `listed ${changes.length} of ${process.env.CHANGED_FILES} changed files; running everything`,
      ],
    };
  } else {
    const files = runOrThrow(['git', 'ls-files']).split('\n').filter(Boolean);
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
    const edges = findEdges(
      files,
      (file) => readFileSync(file, 'utf8'),
      alwaysRunSpecs(ci),
      changes.flatMap(({ file, previous }) =>
        previous ? [file, previous] : [file]
      )
    );
    result = classify(changes, edges);
    isPagesOn = hasPagesChange(changes);
  }
  for (const reason of result.reasons) console.log(reason);
  const lines = [
    ...JOBS.map((job) => `${job}=${result.affected[job]}`),
    `help=${hasHelpChange(changes)}`,
    `pages=${isPagesOn}`,
  ];
  console.log(lines.join(' '));
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
}
