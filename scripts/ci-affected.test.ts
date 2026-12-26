import { describe, expect, test } from 'bun:test';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'; // node-import:ignore: cpSync/mkdirSync/mkdtempSync/rmSync and writeFileSync with a mode; Bun has no copy, mkdir, temp-dir or recursive-remove API, and readFileSync feeds the synchronous read callback of findEdges
import { tmpdir } from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join/resolve; Bun has no path API
import {
  alwaysRunSpecs,
  ciJobBlocks,
  classify,
  findEdges,
  hasHelpChange,
  literalsIn,
  ownJobs,
  parseChanges,
  type Edge,
} from './ci-affected';
import { run as runChild, runOrThrow } from '../.claude/hooks/run.ts';

const ran = (files: string[], edges: Edge[] = []) => {
  const { affected } = classify(
    files.map((file) => ({ file })),
    edges
  );
  return Object.entries(affected)
    .filter(([, on]) => on)
    .map(([job]) => job);
};

describe('ownJobs', () => {
  test('the classifier, ci.yml and the composite actions run everything', () => {
    for (const file of [
      '.github/workflows/ci.yml',
      '.github/actions/setup-bun/action.yml',
      'scripts/ci-affected.ts',
    ]) {
      expect(ownJobs(file)).toEqual(['api', 'app', 'ops', 'seed', 'site']);
    }
  });

  test('a root file runs everything unless it is Markdown', () => {
    expect(ownJobs('bun.lock')).toHaveLength(5);
    expect(ownJobs('.bun-version')).toHaveLength(5);
    expect(ownJobs('README.md')).toEqual([]);
  });

  test('api/ runs every job that starts the BFF', () => {
    expect(ownJobs('api/main.go')).toEqual(['api', 'app', 'ops', 'seed']);
  });

  test('the generated response types run api, which checks them, as well as app', () => {
    expect(ownJobs('app/src/lib/bff.generated.ts')).toEqual(['api', 'app']);
  });

  test('app/ runs app, plus ops for its dependencies and seed for the seed paths', () => {
    expect(ownJobs('app/src/routes/+page.svelte')).toEqual(['app']);
    expect(ownJobs('app/bun.lock')).toEqual(['app', 'ops', 'site']);
    expect(ownJobs('app/package.json')).toEqual(['app', 'ops', 'site']);
    expect(ownJobs('app/e2e/stack.ts')).toEqual(['app', 'seed']);
    expect(ownJobs('app/src/routes/typicalAgency.ts')).toEqual(['app', 'seed']);
  });

  test('ops/ runs ops alone', () => {
    expect(ownJobs('ops/src/routes/+page.svelte')).toEqual(['ops']);
  });

  test('site/ runs site alone', () => {
    expect(ownJobs('site/src/routes/+page.svelte')).toEqual(['site']);
    expect(ownJobs('site/static/indexnow.txt')).toEqual(['site']);
  });

  test('a tree no gated job builds runs nothing by itself', () => {
    for (const file of [
      'docs/adr/0001.md',
      'scripts/indexnow.ts',
      '.claude/hooks/gate.ts',
      '.impeccable/notes.md',
      '.github/workflows/firebase-hosting-merge.yml',
      'terraform/main.tf',
      'gcp-dashboard/src/x.ts',
    ]) {
      expect(ownJobs(file)).toEqual([]);
    }
  });

  test('a tree it does not know runs everything', () => {
    expect(ownJobs('mobile/src/x.ts')).toHaveLength(5);
  });
});

describe('literalsIn', () => {
  test('skips line, block and HTML comments in code', () => {
    const source = [
      "// see '../docs/a.md'",
      "/* '../docs/b.md' */",
      " * '../docs/c.md'",
      "<!-- '../docs/d.md' -->",
      "const x = '../ops/src/x.ts'; // '../docs/e.md'",
      "const url = 'https://example.com/a';",
    ].join('\n');
    expect(literalsIn('app/x.ts', source)).toEqual([
      '../ops/src/x.ts',
      'https://example.com/a',
    ]);
  });

  test('reads unquoted tokens in YAML and shell, without comments', () => {
    const source = [
      '# bash ../scripts/a.sh',
      '  run: bash ../scripts/b.sh --flag',
    ].join('\n');
    expect(literalsIn('x.yml', source)).toContain('../scripts/b.sh');
    expect(literalsIn('x.yml', source)).not.toContain('../scripts/a.sh');
  });
});

describe('findEdges', () => {
  const files = [
    'app/src/lib/versionSkew.ts',
    'app/src/lib/clientRegister.ts',
    'app/src/routes/x.svelte',
    'app/src/lib/copy.usage.spec.ts',
    'app/src/lib/swept.usage.spec.ts',
    'app/e2e/stack.ts',
    'ops/src/hooks.client.ts',
    'ops/src/routes/staff/+page.svelte',
    'ops/playwright.config.ts',
    'api/internal/contracts/pdf_test.go',
    'api/internal/payments/listen_test.go',
    'scripts/stripe-listen.sh',
    'scripts/install-bun.sh',
    'scripts/pull-hub-images.sh',
    'docs/a.md',
    '.github/actions/setup-bun/action.yml',
    '.github/workflows/ci.yml',
  ];
  const sources: Record<string, string> = {
    'ops/src/hooks.client.ts':
      "import { reload } from '../../app/src/lib/versionSkew.js';",
    'ops/playwright.config.ts': "import { x } from '../app/e2e/stack';",
    'api/internal/contracts/pdf_test.go':
      'src, _ := os.ReadFile("../../../app/src/lib/clientRegister.ts")',
    'api/internal/payments/listen_test.go':
      'src, _ := os.ReadFile("../../../scripts/stripe-listen.sh")',
    'app/src/lib/copy.usage.spec.ts':
      "const globs = ['../ops/src/**/*.svelte', '../docs/a.md'];",
    'app/src/lib/swept.usage.spec.ts': "const globs = ['../docs/a.md'];",
    'app/src/routes/x.svelte': "import y from '../lib/versionSkew';",
    '.github/actions/setup-bun/action.yml':
      '      run: bash "$GITHUB_WORKSPACE/scripts/install-bun.sh"',
    '.github/workflows/ci.yml': [
      'jobs:',
      '  scripts:',
      '    steps:',
      '      - run: bash scripts/stripe-listen.sh',
      '  app:',
      '    steps:',
      '      - run: bash ../scripts/pull-hub-images.sh',
      '  docs:',
      '    steps:',
      '      - run: >-',
      '          bunx vitest',
      '          src/lib/swept.usage.spec.ts',
    ].join('\n'),
  };
  const ci = sources['.github/workflows/ci.yml'] ?? '';
  const edges = findEdges(
    files,
    (file) => sources[file] ?? '',
    alwaysRunSpecs(ci)
  );
  const pairs = edges.map(({ consumer, target }) => `${consumer} <- ${target}`);

  test('a code import widens to the directory it belongs to', () => {
    expect(pairs).toContain('ops <- app/src/lib/');
    expect(pairs).toContain('ops <- app/e2e/');
  });

  test('a Go read stays on the one file it reads', () => {
    expect(pairs).toContain('api <- app/src/lib/clientRegister.ts');
    expect(pairs).toContain('api <- scripts/stripe-listen.sh');
  });

  test('a glob is a directory', () => {
    expect(pairs).toContain('app <- ops/src/');
  });

  test('a composite action reads for every job', () => {
    expect(pairs).toContain('all <- scripts/install-bun.sh');
  });

  test('ci.yml reads for the gated job its step is in, and for no other', () => {
    expect(pairs).toContain('app <- scripts/pull-hub-images.sh');
    expect(pairs.filter((pair) => pair.includes('stripe-listen'))).toEqual([
      'api <- scripts/stripe-listen.sh',
    ]);
  });

  test('a read the consumer already runs on, or inside its own tree, is no edge', () => {
    expect(pairs.some((pair) => pair.startsWith('app <- app/'))).toBe(false);
    expect(pairs).toContain('app <- docs/a.md');
    expect(
      edges.some(({ from }) => from === 'app/src/lib/swept.usage.spec.ts')
    ).toBe(false);
  });
});

const pairsOf = (
  files: string[],
  sources: Record<string, string>,
  known: string[] = []
) =>
  findEdges(files, (file) => sources[file] ?? '', new Set(), known).map(
    ({ consumer, target }) => `${consumer} <- ${target}`
  );

describe('findEdges, following and gone files', () => {
  test('follows what an imported tree imports outside itself', () => {
    const pairs = pairsOf(
      ['ops/src/a.ts', 'app/src/lib/b.ts', 'app/scripts/c.ts'],
      {
        'ops/src/a.ts': "import b from '../../app/src/lib/b.ts';",
        'app/src/lib/b.ts': "import c from '../../scripts/c.ts';",
      }
    );
    expect(pairs).toEqual(['ops <- app/src/lib/', 'ops <- app/scripts/']);
  });

  test('does not follow a file a Go test reads as text', () => {
    const pairs = pairsOf(
      ['api/x_test.go', 'app/src/lib/b.ts', 'app/e2e/c.ts'],
      {
        'api/x_test.go': 'os.ReadFile("../app/src/lib/b.ts")',
        'app/src/lib/b.ts': "import c from '../../e2e/c.ts';",
      }
    );
    expect(pairs).toEqual(['api <- app/src/lib/b.ts']);
  });

  test('does not follow a test file inside an imported tree', () => {
    const pairs = pairsOf(
      [
        'ops/src/a.ts',
        'app/src/lib/b.ts',
        'app/src/lib/b.spec.ts',
        'app/e2e/c.ts',
      ],
      {
        'ops/src/a.ts': "import b from '../../app/src/lib/b.ts';",
        'app/src/lib/b.spec.ts': "import c from '../../e2e/c.ts';",
      }
    );
    expect(pairs).toEqual(['ops <- app/src/lib/']);
  });

  test('a glob of a whole top-level tree is an edge', () => {
    const pairs = pairsOf(['app/src/lib/x.spec.ts', 'docs/a.md'], {
      'app/src/lib/x.spec.ts': "globFiles('docs/**/*.md', { cwd: repoRoot });",
    });
    expect(pairs).toEqual(['app <- docs/']);
  });

  test('a path joined from segments is an edge', () => {
    const pairs = pairsOf(['app/src/lib/x.spec.ts', 'docs/adr/a.md'], {
      'app/src/lib/x.spec.ts': "path.join(appRoot, '..', 'docs', 'adr');",
    });
    expect(pairs).toEqual(['app <- docs/']);
  });

  test('a read of a file the pull request deletes still resolves', () => {
    const files = ['api/x_test.go'];
    const sources = { 'api/x_test.go': 'os.ReadFile("../terraform/gone.tf")' };
    expect(pairsOf(files, sources)).toEqual([]);
    expect(pairsOf(files, sources, ['terraform/gone.tf'])).toEqual([
      'api <- terraform/gone.tf',
    ]);
  });
});

describe('classify', () => {
  const edges: Edge[] = [
    { consumer: 'ops', from: 'ops/x.ts', target: 'app/src/lib/' },
    {
      consumer: 'api',
      from: 'api/x_test.go',
      target: 'app/src/lib/clientRegister.ts',
    },
    { consumer: 'all', from: 'action.yml', target: 'scripts/install-bun.sh' },
  ];

  test('an app route runs app alone', () => {
    expect(ran(['app/src/routes/x.svelte'], edges)).toEqual(['app']);
  });

  test('a file under a directory edge runs its reader', () => {
    expect(ran(['app/src/lib/dates.ts'], edges)).toEqual(['app', 'ops']);
  });

  test('a file edge runs its reader on that file only', () => {
    expect(ran(['app/src/lib/clientRegister.ts'], edges)).toEqual([
      'api',
      'app',
      'ops',
    ]);
  });

  test('an all edge runs everything', () => {
    expect(ran(['scripts/install-bun.sh'], edges)).toHaveLength(5);
  });

  test('a rename is judged on both of its paths', () => {
    const { affected } = classify(
      [{ file: 'docs/x.ts', previous: 'ops/src/x.ts' }],
      []
    );
    expect(affected.ops).toBe(true);
  });

  test('a rename turns on a reader of its old path', () => {
    const { affected } = classify(
      [
        {
          file: 'app/src/lib/register.ts',
          previous: 'app/src/lib/clientRegister.ts',
        },
      ],
      edges
    );
    expect(affected.api).toBe(true);
  });

  test('each job it turns on carries the file that did it', () => {
    const { reasons } = classify([{ file: 'app/src/lib/dates.ts' }], edges);
    expect(reasons).toEqual([
      'app: app/src/lib/dates.ts',
      'ops: app/src/lib/dates.ts, read by ops/x.ts',
    ]);
  });
});

describe('parseChanges', () => {
  test('reads a path and an optional previous path per line', () => {
    expect(parseChanges('a/b.ts\t\nc/d.ts\te/f.ts\n\n')).toEqual([
      { file: 'a/b.ts' },
      { file: 'c/d.ts', previous: 'e/f.ts' },
    ]);
  });
});

describe('ciJobBlocks', () => {
  test('splits jobs at two-space indentation', () => {
    const blocks = ciJobBlocks(
      'on:\n  push:\njobs:\n  a:\n    x: 1\n  b-c:\n    y: 2\n'
    );
    expect(blocks.keys().toArray()).toEqual(['a', 'b-c']);
    expect(blocks.get('b-c')).toContain('y: 2');
  });
});

const root = path.resolve(import.meta.dir, '..');
const script = path.join(root, 'scripts/ci-affected.ts');

const run = (
  stdin: string,
  changed: string,
  extra: Record<string, string> = {}
) => {
  const temporary = mkdtempSync(path.join(tmpdir(), 'ci-affected-'));
  const output = path.join(temporary, 'out');
  const result = runChild(['bun', script], {
    cwd: root,
    input: stdin,
    env: {
      ...process.env,
      RUN_EVERYTHING: '',
      CHANGED_FILES: changed,
      GITHUB_OUTPUT: output,
      ...extra,
    },
  });
  return {
    status: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    written: readFileSync(output, 'utf8'),
  };
};

describe('the command', () => {
  test('runs everything, with the reason, when the workflow asks for it', () => {
    const { written, stdout } = run('', '', {
      RUN_EVERYTHING: 'a scheduled run',
    });
    expect(written).toBe(
      'api=true\napp=true\nops=true\nseed=true\nsite=true\nhelp=false\npages=true\n'
    );
    expect(stdout).toContain('a scheduled run; running everything');
  });

  test('runs nothing for an empty range', () => {
    const { written } = run('', '0');
    expect(written).toBe(
      'api=false\napp=false\nops=false\nseed=false\nsite=false\nhelp=false\npages=false\n'
    );
  });

  test('runs everything when the list does not hold every changed file', () => {
    const { written, stdout } = run('docs/a.md\t\n', '2');
    expect(written).toBe(
      'api=true\napp=true\nops=true\nseed=true\nsite=true\nhelp=false\npages=true\n'
    );
    expect(stdout).toContain('listed 1 of 2 changed files');
  });

  test('runs nothing for the pull request that started this (#3353)', () => {
    const changed = [
      '.github/workflows/firebase-hosting-merge.yml',
      'scripts/indexnow.test.ts',
      'scripts/indexnow.ts',
    ];
    const { written } = run(changed.join('\t\n') + '\t\n', '3');
    expect(written).toBe(
      'api=false\napp=false\nops=false\nseed=false\nsite=false\nhelp=false\npages=false\n'
    );
  });
});

const helpOf = (...changed: string[]) =>
  /^help=(.*)$/m.exec(
    run(changed.join('\t\n') + '\t\n', String(changed.length)).written
  )?.[1];

describe("the check of Help's labels", () => {
  test('runs with a change to what Help says', () => {
    expect(helpOf('site/src/lib/help/content/sections/on-call.ts')).toBe(
      'true'
    );
    expect(
      hasHelpChange([
        { file: 'x', previous: 'site/src/lib/help/content/pages.ts' },
      ])
    ).toBe(true);
  });

  test('stays off for a change to the app, or to how Help is built', () => {
    expect(
      helpOf('app/src/lib/roles.ts', 'site/src/lib/help/HelpPage.svelte')
    ).toBe('false');
  });

  test('is a step of the site job, on a pull request that changes Help', () => {
    const site = ciJobBlocks(
      readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8')
    ).get('site');
    expect(site).toContain(
      "if: github.event_name == 'pull_request' && needs.changes.outputs.help == 'true'\n        run: bun scripts/help-labels.ts"
    );
  });
});

const pagesOf = (...changed: string[]) =>
  /^pages=(.*)$/m.exec(
    run(changed.join('\t\n') + '\t\n', String(changed.length)).written
  )?.[1];

describe('what starts the Practice page bundle', () => {
  test.each([
    'api/db/migrations/20261226000000_x.sql',
    'scripts/sync-practice-pages.ts',
    '.github/workflows/practice-pages.yml',
  ])('a change to %s does', (file) => {
    expect(pagesOf(file)).toBe('true');
  });

  test('a change to the rest of the API or to the site does not', () => {
    expect(
      pagesOf('api/internal/clients/service.go', 'site/src/routes/+page.svelte')
    ).toBe('false');
  });
});

describe('this repository', () => {
  const files = runOrThrow(['git', 'ls-files'], { cwd: root })
    .split('\n')
    .filter(Boolean);
  const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
  const edges = findEdges(
    files,
    read,
    alwaysRunSpecs(read('.github/workflows/ci.yml'))
  );
  const pairs = new Set(
    edges.map(({ consumer, target }) => `${consumer} <- ${target}`)
  );

  test('finds the reads between trees that are known to exist', () => {
    for (const pair of [
      'api <- app/src/lib/clientRegister.ts',
      'api <- scripts/stripe-listen.sh',
      'api <- terraform/cloud_run.tf',
      'ops <- app/src/lib/',
      'ops <- app/e2e/',
      'ops <- scripts/svelte-generated-branches.ts',
      'app <- scripts/svelte-generated-branches.ts',
      'app <- ops/src/',
      'all <- scripts/install-playwright-deps.sh',
      'all <- scripts/install-bun.sh',
      'site <- app/src/lib/components/',
      'site <- app/src/lib/',
      'site <- app/src/copy/',
      'site <- api/internal/legal/',
      'site <- api/internal/payerrates/rates.json',
    ]) {
      expect(pairs).toContain(pair);
    }
  });

  const jobsFor = (...changed: string[]) =>
    Object.entries(
      classify(
        changed.map((file) => ({ file })),
        edges
      ).affected
    )
      .filter(([, on]) => on)
      .map(([job]) => job);

  describe('what runs site', () => {
    test('a change under site/ runs site alone', () => {
      expect(jobsFor('site/src/routes/+page.svelte')).toEqual(['site']);
      expect(jobsFor('site/src/lib/searchPages.ts')).toEqual(['site']);
    });

    test("Help's lists run app too, since the picture command reads them", () => {
      expect(jobsFor('site/src/lib/help/content/pages.ts')).toContain('app');
    });

    test('an app component, primitive or stylesheet the site imports runs site', () => {
      for (const file of [
        'app/src/lib/components/TextInput.svelte',
        'app/src/lib/primitives/primitives.ts',
        'app/src/lib/styles/app.css',
        'app/eslint.restrictions.js',
        'app/package.json',
        'app/bun.lock',
      ]) {
        expect(jobsFor(file)).toContain('site');
      }
    });

    test('a file the site specs read runs site', () => {
      for (const file of [
        'api/internal/legal/history.json',
        'api/internal/payerrates/rates.json',
        'docs/environment.md',
        'docs/copy/pricing-page.md',
        'scripts/install-playwright-deps.sh',
      ]) {
        expect(jobsFor(file)).toContain('site');
      }
    });

    test('a change to the workflow, the classifier or a root file runs site', () => {
      for (const file of [
        '.github/workflows/ci.yml',
        '.github/actions/setup-bun/action.yml',
        'scripts/ci-affected.ts',
        'package.json',
      ]) {
        expect(jobsFor(file)).toContain('site');
      }
    });

    test('a change nothing in the site reads leaves site off', () => {
      for (const file of [
        'api/internal/clients/service.go',
        'terraform/cloud_run.tf',
        'docs/adr/0001.md',
        'ops/src/routes/+page.svelte',
        'app/src/routes/staff/+page.svelte',
        'app/e2e/stack.ts',
        'scripts/indexnow.ts',
      ]) {
        expect(jobsFor(file)).not.toContain('site');
      }
    });
  });

  test('a script only api-test runs turns api on', () => {
    expect(
      findEdges(
        ['.github/workflows/ci.yml', 'scripts/pull-hub-images.sh'],
        () =>
          'jobs:\n  api-test:\n    steps:\n      - run: bash ../scripts/pull-hub-images.sh\n',
        new Set()
      )
    ).toEqual([
      {
        consumer: 'api',
        from: '.github/workflows/ci.yml',
        target: 'scripts/pull-hub-images.sh',
      },
    ]);
  });

  test('the docs job lists specs that exist', () => {
    const specs = alwaysRunSpecs(read('.github/workflows/ci.yml'));
    expect(specs.size).toBeGreaterThan(0);
    for (const spec of specs) expect(files).toContain(spec);
  });

  // Until the ruleset names `repo-checks` and `docs` goes (#4876).
  test('repo-checks runs the same specs as the docs job', () => {
    const ci = read('.github/workflows/ci.yml');
    const specs = ciJobBlocks(ci)
      .get('repo-checks')
      ?.matchAll(/^\s+(src\/\S+\.spec\.ts)$/gm)
      .map(([, spec]) => `app/${spec}`);
    expect(new Set(specs)).toEqual(alwaysRunSpecs(ci));
  });

  test('every gated job in ci.yml is classified', () => {
    const ci = read('.github/workflows/ci.yml');
    const gated = {
      api: 'api',
      'api-image': 'api',
      'api-lint': 'api',
      'api-test': 'api',
      app: 'app',
      'app-e2e': 'app',
      'app-lint': 'app',
      'app-unit': 'app',
      ops: 'ops',
      seed: 'seed',
      site: 'site',
    };
    for (const [job, output] of Object.entries(gated)) {
      expect(ciJobBlocks(ci).get(job)).toContain(
        `needs.changes.outputs.${output} == 'true'`
      );
    }
  });
});

describe('the trunk deploy gates in ci.yml', () => {
  const ci = readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  const blocks = ciJobBlocks(ci);
  const ORDER = ['migrate', 'deploy-api', 'deploy-ops'] as const;
  const gate = (job: string) => {
    const expression = /^ {4}if: \$\{\{ (.*) \}\}$/m.exec(
      blocks.get(job) ?? ''
    )?.[1];
    if (!expression) throw new Error(`no if: on ${job}`);
    const js = expression
      .replace('!cancelled()', 'true')
      .replace("github.ref == 'refs/heads/trunk'", 'true')
      .replace("github.event_name == 'push'", 'true')
      .replaceAll(/needs\.changes\.outputs\.([\w-]+)/g, "outputs['$1']")
      .replaceAll(/needs\.([\w-]+)\.result/g, "results['$1']");
    return new Function('results', 'outputs', `return ${js};`) as (
      results: Record<string, string>,
      outputs: Record<string, string>
    ) => boolean;
  };

  const deployed = (
    on: { api: boolean; app: boolean; ops: boolean },
    failing: string[] = []
  ) => {
    const outputs = Object.fromEntries(
      Object.entries(on).map(([job, value]) => [job, String(value)])
    );
    const result = (job: string, isRunning: boolean) => {
      if (!isRunning) return 'skipped';
      return failing.includes(job) ? 'failure' : 'success';
    };
    const results: Record<string, string> = {
      api: result('api', on.api),
      'api-image': result('api-image', on.api),
      app: result('app', on.app),
      ops: result('ops', on.ops),
    };
    for (const job of ORDER)
      results[job] = result(job, gate(job)(results, outputs));
    return ORDER.filter((job) => results[job] === 'success');
  };

  // Runs the `changes` job's own step for a site-only push that follows a
  // migration commit. The `gh` stand-in answers with the migration commit
  // when the step does not ask for passing runs only.
  const siteOnlyPushAfterMigration = (hasMigrationRunPassed: boolean) => {
    const workflow = Bun.YAML.parse(ci) as {
      jobs: { changes: { steps: { id?: string; run?: string }[] } };
    };
    const step = workflow.jobs.changes.steps.find(
      ({ id }) => id === 'classify'
    )?.run;
    if (!step) throw new Error('no classify step in the changes job');

    const base = mkdtempSync(path.join(tmpdir(), 'ci-range-'));
    try {
      const origin = path.join(base, 'origin');
      const checkout = path.join(base, 'checkout');
      const bin = path.join(base, 'bin');
      const output = path.join(base, 'output');
      const git = (...argv: string[]) =>
        runOrThrow(['git', '-C', origin, ...argv]).trim();
      const commit = (message: string, files: Record<string, string>) => {
        for (const [file, text] of Object.entries(files)) {
          const target = path.join(origin, file);
          mkdirSync(path.dirname(target), { recursive: true });
          writeFileSync(target, text);
        }
        git('add', '-A');
        git('commit', '-q', '-m', message);
        return git('rev-parse', 'HEAD');
      };

      runOrThrow(['git', 'init', '-q', '-b', 'trunk', origin]);
      git('config', 'user.email', 'test@example.com');
      git('config', 'user.name', 'Test User');
      for (const file of [
        '.github/workflows/ci.yml',
        '.claude/hooks/run.ts',
        'scripts/ci-affected.ts',
      ]) {
        cpSync(path.join(root, file), path.join(origin, file));
      }
      const passed = commit('a commit whose run passed', {
        'api/db/migrations/00001_first.sql': 'select 1;\n',
        'site/src/routes/+page.svelte': '<h1>Before</h1>\n',
      });
      const migration = commit('a migration', {
        'api/db/migrations/00002_second.sql': 'select 2;\n',
      });
      const siteOnly = commit('site/ only', {
        'site/src/routes/+page.svelte': '<h1>After</h1>\n',
      });
      const clone = ['git', 'clone', '-q', '--depth=1'];
      runOrThrow([...clone, `file://${origin}`, checkout]);

      mkdirSync(bin);
      writeFileSync(
        path.join(bin, 'gh'),
        [
          '#!/usr/bin/env bash',
          'case "$2" in',
          `  */ci.yml/runs*status=success*) echo ${hasMigrationRunPassed ? migration : passed} ;;`,
          `  */ci.yml/runs*) echo ${migration} ;;`,
          `  */compare/*...${siteOnly}) echo ahead ;;`,
          '  *) echo "unexpected: $*" >&2; exit 1 ;;',
          'esac',
          '',
        ].join('\n'),
        { mode: 0o755 }
      );

      const { stdout } = runChild(['bash', '-e', '-c', step], {
        cwd: checkout,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          EVENT: 'push',
          REPO: 'owner/repo',
          SHA: siteOnly,
          RUNNER_TEMP: base,
          RUN_EVERYTHING: '',
          GITHUB_OUTPUT: output,
        },
      });
      const written = readFileSync(output, 'utf8');
      const isOn = (job: string) => written.includes(`${job}=true\n`);
      return {
        stdout,
        written,
        ran: deployed({ api: isOn('api'), app: isOn('app'), ops: isOn('ops') }),
      };
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  };

  test('a site-only push after a migration whose run was canceled runs migrate (#3305)', () => {
    const push = siteOnlyPushAfterMigration(false);
    expect(push.stdout).toContain('api/db/migrations/00002_second.sql');
    expect(push.written).toBe(
      'api=true\napp=true\nops=true\nseed=true\nsite=true\nhelp=false\npages=true\n'
    );
    expect(push.ran).toContain('migrate');
  });

  test('a site-only push after a migration whose run passed runs site alone', () => {
    const push = siteOnlyPushAfterMigration(true);
    expect(push.written).toBe(
      'api=false\napp=false\nops=false\nseed=false\nsite=true\nhelp=false\npages=false\n'
    );
    expect(push.ran).toEqual([]);
  });

  describe('the api job, which stands for api-lint and api-test (#3899)', () => {
    type CiJob = {
      if: string;
      needs: string[];
      steps: { run: string; env: Record<string, string> }[];
    };
    const { jobs } = Bun.YAML.parse(ci) as { jobs: { api: CiJob } };
    const { api } = jobs;

    test('waits for both, and runs even when one of them failed', () => {
      expect(api.needs).toEqual(['changes', 'api-lint', 'api-test']);
      expect(api.if).toStartWith('${{ always() && ');
    });

    const outcome = (results: Record<string, string>) => {
      const [step] = api.steps;
      if (!step) throw new Error('no step in the api job');
      const environment = Object.fromEntries(
        Object.entries(step.env).map(([name, value]) => {
          const job = /^\$\{\{ needs\.([\w-]+)\.result \}\}$/.exec(value)?.[1];
          return [name, results[job ?? ''] ?? ''];
        })
      );
      return runChild(['bash', '-e', '-c', step.run], {
        env: { ...process.env, ...environment },
      }).exitCode;
    };

    test('passes only when both passed', () => {
      expect(outcome({ 'api-lint': 'success', 'api-test': 'success' })).toBe(0);
      for (const bad of ['failure', 'cancelled', 'skipped', '']) {
        expect(outcome({ 'api-lint': 'success', 'api-test': bad })).not.toBe(0);
        expect(outcome({ 'api-lint': bad, 'api-test': 'success' })).not.toBe(0);
      }
    });
  });

  test('an api range whose api job fails migrates and deploys nothing', () => {
    expect(deployed({ api: true, app: true, ops: true }, ['api'])).toEqual([]);
  });

  test('a docs-only range deploys nothing', () => {
    expect(deployed({ api: false, app: false, ops: false })).toEqual([]);
  });

  test('an app-only range deploys doula-api (with app/ bundled) alone, with no migration', () => {
    expect(deployed({ api: false, app: true, ops: false })).toEqual([
      'deploy-api',
    ]);
  });

  test('an ops-only range deploys doula-ops (with ops/ bundled) alone, with no migration', () => {
    expect(deployed({ api: false, app: false, ops: true })).toEqual([
      'deploy-ops',
    ]);
  });

  test('an api range migrates and deploys everything', () => {
    expect(deployed({ api: true, app: true, ops: true })).toEqual([...ORDER]);
  });

  test('an api range whose app suite fails migrates and deploys nothing', () => {
    expect(deployed({ api: true, app: true, ops: true }, ['app'])).toEqual([]);
  });

  test('an api range whose migration fails deploys nothing', () => {
    expect(deployed({ api: true, app: true, ops: true }, ['migrate'])).toEqual(
      []
    );
  });

  test('an app range whose ops suite fails does not deploy the app', () => {
    expect(deployed({ api: false, app: true, ops: true }, ['ops'])).toEqual([]);
  });
});
