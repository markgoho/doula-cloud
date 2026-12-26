/**
 * A workflow outside `ci.yml` that reads the production database must not
 * start on a trunk push: `migrate` starts at the same moment, so a query could
 * reach a table before it exists (#3204, #4121). `ci.yml` starts the bundle
 * itself, after `migrate` (#4875).
 */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: readdirSync/readFileSync at module load; Bun's file API is async
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API

const WORKFLOWS = path.join(import.meta.dir, '..', '.github', 'workflows');
const PAGES = 'practice-pages.yml';

type Job = {
  if?: string;
  needs?: string[];
  permissions?: Record<string, string>;
  steps?: { run?: string; with?: Record<string, string> }[];
};
type Workflow = { on: Record<string, unknown>; jobs: Record<string, Job> };

const workflows = new Map(
  fs
    .readdirSync(WORKFLOWS)
    .filter((file) => file.endsWith('.yml'))
    .map((file) => [
      file,
      Bun.YAML.parse(
        fs.readFileSync(path.join(WORKFLOWS, file), 'utf8')
      ) as Workflow,
    ])
);

const isDatabaseReader = (workflow: Workflow) =>
  /cloud-sql-proxy|doula-cloud-pg|sync-practice-pages\.ts bundle/.test(
    JSON.stringify(workflow.jobs)
  );

function startsBesideMigrate(all: Map<string, Workflow>): string[] {
  return [...all]
    .filter(
      ([file, workflow]) =>
        file !== 'ci.yml' && isDatabaseReader(workflow) && 'push' in workflow.on
    )
    .map(([file]) => file);
}

const starter = workflows.get('ci.yml')?.jobs['practice-pages'];

function isStarted(
  migrate: string,
  { api, pages }: { api: boolean; pages: boolean }
): boolean {
  const js = (starter?.if ?? '')
    .replace(/^\$\{\{ (.*) \}\}$/, '$1')
    .replace('!cancelled()', 'true')
    .replace("github.ref == 'refs/heads/trunk'", 'true')
    .replace("github.event_name == 'push'", 'true')
    .replaceAll('needs.migrate.result', 'migrate')
    .replaceAll(/needs\.changes\.outputs\.(\w+)/g, 'outputs.$1');
  const evaluate = new Function('migrate', 'outputs', `return ${js};`) as (
    migrate: string,
    outputs: Record<string, string>
  ) => boolean;
  return evaluate(migrate, { api: String(api), pages: String(pages) });
}

describe('the order of the workflows that read the production database', () => {
  test('the bundle is recognized as one of them', () => {
    const pages = workflows.get(PAGES);
    expect(pages && isDatabaseReader(pages)).toBe(true);
  });

  test('none outside ci.yml starts on a push', () => {
    expect(startsBesideMigrate(workflows)).toEqual([]);
  });

  test('one that does is refused', () => {
    const pages = workflows.get(PAGES);
    if (!pages) throw new Error(`no ${PAGES}`);
    const edited = new Map(workflows).set(PAGES, {
      ...pages,
      on: { ...pages.on, push: { branches: ['trunk'] } },
    });
    expect(startsBesideMigrate(edited)).toEqual([PAGES]);
  });
});

describe("ci.yml's practice-pages job", () => {
  const migration = { api: true, pages: true };

  test('starts the bundle after a migrate that succeeded', () => {
    expect(starter?.needs).toEqual(['changes', 'migrate']);
    expect(isStarted('success', migration)).toBe(true);
  });

  test.each(['failure', 'skipped'])(
    'starts nothing when a migration is in the range and migrate ended as %s',
    (migrate) => {
      expect(isStarted(migrate, migration)).toBe(false);
    }
  );

  test('starts the bundle for a change to the script alone, which leaves migrate off', () => {
    expect(isStarted('skipped', { api: false, pages: true })).toBe(true);
  });

  test('starts nothing when nothing the bundle reads changed', () => {
    expect(isStarted('success', { api: true, pages: false })).toBe(false);
  });

  test('may start a workflow, and names the commit to bundle with', () => {
    expect(starter?.permissions).toEqual({ actions: 'write' });
    expect(starter?.steps?.[0]?.run).toContain(
      `gh workflow run ${PAGES} --repo "$GITHUB_REPOSITORY" --ref trunk -f commit="$GITHUB_SHA"`
    );
    expect(
      workflows.get(PAGES)?.jobs['bundle']?.steps?.[0]?.with?.['ref']
    ).toBe('${{ inputs.commit || github.sha }}');
  });
});
