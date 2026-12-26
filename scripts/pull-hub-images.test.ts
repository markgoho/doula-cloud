/**
 * `scripts/pull-hub-images.sh` (#3223): spawns the real script against a
 * stand-in `docker` on PATH, with the retry backoff set to zero, and checks
 * that each job running a Docker Hub image through testcontainers or compose
 * pulls it through the script first.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/rmSync, and sync reads inside synchronous helpers; Bun has no temp-directory or recursive-remove API
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { run as runChild } from '../.claude/hooks/run.ts';

const SCRIPT = path.join(import.meta.dir, 'pull-hub-images.sh');
const ROOT = path.join(import.meta.dir, '..');

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pull-hub-images-test-'));
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

/**
A `docker` that fails its first `failures` pulls and knows only what it tagged.
*/
function run(failures: number, ...references: string[]) {
  const log = path.join(directory, 'docker.log');
  const tags = path.join(directory, 'tags');
  const pulls = path.join(directory, 'pulls');
  fs.writeFileSync(
    path.join(directory, 'docker'),
    [
      '#!/usr/bin/env bash',
      `echo "$*" >> "${log}"`,
      'case "$1" in',
      '  pull)',
      `    n=$(( $(cat "${pulls}" 2>/dev/null || echo 0) + 1 ))`,
      `    echo "$n" > "${pulls}"`,
      `    [ "$n" -le ${failures} ] && { echo "Error response from daemon: 504 Gateway Timeout" >&2; exit 1; }`,
      '    exit 0 ;;',
      `  tag) echo "$3" >> "${tags}" ;;`,
      `  image) grep -qxF "$3" "${tags}" 2>/dev/null || { echo "No such image: $3" >&2; exit 1; } ;;`,
      'esac',
      '',
    ].join('\n'),
    { mode: 0o755 }
  );
  const result = runChild(['bash', SCRIPT, ...references], {
    env: {
      ...process.env,
      PATH: `${directory}:${process.env.PATH}`,
      RETRY_BACKOFF_SECONDS: '0',
    },
  });
  const calls = fs.existsSync(log)
    ? fs.readFileSync(log, 'utf8').trim().split('\n')
    : [];
  return {
    status: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    calls,
  };
}

describe('pull-hub-images.sh', () => {
  test('pulls each image from the mirror and tags it with the ref asked for', () => {
    const result = run(
      0,
      'docker.io/library/postgres:16-alpine',
      'testcontainers/ryuk:0.14.0',
      'redis:7'
    );
    expect(result.status).toBe(0);
    expect(result.calls).toEqual([
      'pull mirror.gcr.io/library/postgres:16-alpine',
      'tag mirror.gcr.io/library/postgres:16-alpine docker.io/library/postgres:16-alpine',
      'image inspect docker.io/library/postgres:16-alpine',
      'pull mirror.gcr.io/testcontainers/ryuk:0.14.0',
      'tag mirror.gcr.io/testcontainers/ryuk:0.14.0 testcontainers/ryuk:0.14.0',
      'image inspect testcontainers/ryuk:0.14.0',
      'pull mirror.gcr.io/library/redis:7',
      'tag mirror.gcr.io/library/redis:7 redis:7',
      'image inspect redis:7',
    ]);
  });

  test('survives two failed pulls', () => {
    const result = run(2, 'docker.io/library/postgres:16-alpine');
    expect(result.status).toBe(0);
    expect(result.calls.filter((c) => c.startsWith('pull'))).toHaveLength(3);
  });

  test('fails after three failed pulls, with the registry error in the log', () => {
    const result = run(3, 'docker.io/library/postgres:16-alpine');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('504 Gateway Timeout');
    expect(result.stdout).toContain('::error::docker failed after 3 attempts');
    expect(result.calls.some((c) => c.startsWith('tag'))).toBe(false);
  });

  test('refuses an image that is not on Docker Hub', () => {
    const result = run(0, 'us-central1-docker.pkg.dev/doula-cloud/api/x:1');
    expect(result.status).toBe(2);
    expect(result.stdout).toContain('is not a Docker Hub image');
    expect(result.calls).toEqual([]);
  });

  test('refuses to run with no image', () => {
    expect(run(0).status).toBe(2);
  });
});

describe('ci.yml', () => {
  const ci = fs.readFileSync(
    path.join(ROOT, '.github', 'workflows', 'ci.yml'),
    'utf8'
  );

  /**
  The steps of one job, in order, by name, with each step's text.
  */
  function steps(job: string): { name: string; text: string }[] {
    const body = ci
      .split(new RegExp(String.raw`^  ${job}:\n`, 'm'))[1]
      ?.split(/^ {2}\S/m, 1)[0];
    if (!body) throw new Error(`no ${job} job in ci.yml`);
    return body
      .split(/^ {6}- /m)
      .slice(1)
      .map((text) => ({ name: /name: (.+)/.exec(text)?.[1] ?? '', text }));
  }

  test('api-test pulls the testdb image through the script before Test', () => {
    const api = steps('api-test');
    const pull = api.findIndex((s) => s.text.includes('pull-hub-images.sh'));
    const pullRun = api.findIndex((s) => s.name === 'Test');
    expect(pull).toBeGreaterThanOrEqual(0);
    expect(pull).toBeLessThan(pullRun);
    expect(api[pull]?.text).toContain('internal/testdb/setup.go');
    // Nothing pulls Ryuk's image, so Test must not start it.
    expect(api[pullRun]?.text).toContain(
      "TESTCONTAINERS_RYUK_DISABLED: 'true'"
    );
  });

  test('the Postgres ref api-test pulls is the one testdb asks for', () => {
    const setup = fs.readFileSync(
      path.join(ROOT, 'api', 'internal', 'testdb', 'setup.go'),
      'utf8'
    );
    expect(setup.match(/"docker\.io\/library\/postgres:[^"]+"/g)).toHaveLength(
      1
    );
  });

  for (const job of ['app-e2e', 'ops']) {
    test(`${job} pulls the compose.e2e.yaml images through the script before E2e test`, () => {
      const all = steps(job);
      const pull = all.findIndex((s) => s.text.includes('pull-hub-images.sh'));
      const e2e = all.findIndex((s) => s.name === 'E2e test');
      expect(pull).toBeGreaterThanOrEqual(0);
      expect(pull).toBeLessThan(e2e);
      expect(all[pull]?.text).toContain('app/compose.e2e.yaml');
    });
  }
});
