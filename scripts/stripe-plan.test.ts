/**
 * `scripts/stripe-plan.sh` (#2463): runs the real script in a throwaway
 * repository, with stand-ins for terraform, gcloud and gh on PATH. The
 * stand-in terraform finds a difference when the configuration it is pointed
 * at is not the one the account was last given.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/rmSync/cpSync, and sync writes inside synchronous helpers; Bun has no temp-directory or recursive-remove API
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { run as runChild } from '../.claude/hooks/run.ts';

let directory: string;
let repo: string;

const PLAN = JSON.stringify({
  resource_changes: [
    {
      mode: 'managed',
      address: 'module.stripe.route',
      change: {
        actions: ['update'],
        before: { events: 'secret-old' },
        after: { events: 'secret-new' },
      },
    },
  ],
});

const STAND_INS = {
  terraform: `
dir=""
for arg in "$@"; do case "$arg" in -chdir=*) dir="\${arg#-chdir=}" ;; esac; done
case "$*" in
  *" init "*) exit 0 ;;
  *" show "*) echo '${PLAN}'; exit 0 ;;
esac
[ -e "$FAKE/broken" ] && { echo "no such key"; exit 1; }
cmp -s "$dir/../stripe/events" "$FAKE/account" || exit 2
`,
  gcloud: `
case "$*" in
  *"versions list"*) [ -e "$FAKE/key" ] && echo 1; exit 0 ;;
  *"versions access"*) cat "$FAKE/key" ;;
esac
`,
  gh: `
echo "$*" >> "$FAKE/gh.log"
case "$*" in "issue list"*) cat "$FAKE/issue" 2>/dev/null || true ;; esac
`,
};

function git(...words: string[]) {
  const result = runChild(['git', ...words], { cwd: repo });
  if (result.exitCode !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

function commit(events: string) {
  fs.writeFileSync(path.join(repo, 'terraform/stripe/events'), events);
  git('add', '-A');
  git('commit', '-qm', `events ${events}`);
  return git('rev-parse', 'HEAD');
}

const push = () => git('push', '-q', 'origin', 'HEAD:trunk');
const fake = (name: string, content: string) => {
  fs.writeFileSync(path.join(directory, name), content);
};

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stripe-plan-test-'));
  repo = path.join(directory, 'repo');
  for (const folder of [
    'scripts',
    'terraform/stripe',
    'terraform/stripe-sandbox',
    'terraform/stripe-live',
  ]) {
    fs.mkdirSync(path.join(repo, folder), { recursive: true });
  }
  for (const root of ['stripe-sandbox', 'stripe-live']) {
    fs.writeFileSync(path.join(repo, 'terraform', root, 'main.tf'), '');
  }
  for (const script of ['stripe-plan.sh', 'retry.sh']) {
    fs.copyFileSync(
      path.join(import.meta.dir, script),
      path.join(repo, 'scripts', script)
    );
  }
  for (const [name, body] of Object.entries(STAND_INS)) {
    fs.writeFileSync(
      path.join(directory, name),
      `#!/usr/bin/env bash\n${body}`,
      { mode: 0o755 }
    );
  }
  runChild(['git', 'init', '-q', '--bare', path.join(directory, 'origin.git')]);
  git('init', '-q', '-b', 'trunk');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.hooksPath', '/dev/null');
  git('remote', 'add', 'origin', path.join(directory, 'origin.git'));
  fake('key', 'rk_test_1');
  commit('one');
  push();
  fake('account', 'one');
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

const read = (file: string) =>
  fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';

function plan(event: string, root = 'stripe-sandbox') {
  const summary = path.join(directory, 'summary');
  const result = runChild(['bash', 'scripts/stripe-plan.sh', root], {
    cwd: repo,
    env: {
      ...process.env,
      PATH: `${directory}:${process.env.PATH}`,
      FAKE: directory,
      EVENT_NAME: event,
      PR_HEAD_SHA: git('rev-parse', 'HEAD'),
      REPO: 'o/r',
      GITHUB_STEP_SUMMARY: summary,
    },
  });
  return {
    status: result.exitCode,
    output: result.stdout + result.stderr,
    summary: read(summary),
    gh: read(path.join(directory, 'gh.log')),
  };
}

describe('stripe-plan.sh', () => {
  test('an account that matches is green', () => {
    const result = plan('pull_request');
    expect(result.status).toBe(0);
    expect(result.summary).toContain('No changes');
  });

  test('a root whose key has no version yet is skipped, green', () => {
    fs.rmSync(path.join(directory, 'key'));
    fake('account', 'other');
    const result = plan('push', 'stripe-live');
    expect(result.status).toBe(0);
    expect(result.summary).toContain('doula-cloud-stripe-live-plan-key');
  });

  test('a key of the other account is refused', () => {
    expect(plan('push', 'stripe-live').status).toBe(1);
  });

  test('a plan that cannot run is red and says why', () => {
    fake('broken', '');
    const result = plan('push');
    expect(result.status).toBe(1);
    expect(result.output).toContain('no such key');
  });

  test('a pull request that changes the root reports its plan', () => {
    commit('two');
    const result = plan('pull_request');
    expect(result.status).toBe(0);
    expect(result.summary).toContain('information, not a gate');
    expect(result.summary).toContain('module.stripe.route');
  });

  test('a pull request behind trunk is told to rebase', () => {
    commit('two');
    push();
    git('checkout', '-q', '-b', 'behind', 'HEAD~1');
    fake('account', 'two');
    const result = plan('pull_request');
    expect(result.status).toBe(1);
    expect(result.output).toContain('rebase onto trunk');
  });

  test('a merged change waiting for its apply fails no other pull request', () => {
    const applied = git('rev-parse', 'HEAD');
    commit('two');
    commit('three');
    push();
    const result = plan('pull_request');
    expect(result.status).toBe(0);
    expect(result.summary).toContain(applied);
    expect(result.summary).toContain('events two');
    expect(result.summary).toContain('events three');
    expect(result.gh).toBe('');
  });

  test('a merged change waiting for its apply opens one issue on trunk, and the apply closes it', () => {
    commit('two');
    push();
    expect(plan('push').status).toBe(0);
    expect(plan('push').gh).toContain('issue create');
    fake('issue', '7');
    expect(plan('push').gh).toContain('issue edit 7');
    fake('account', 'two');
    const applied = plan('push');
    expect(applied.status).toBe(0);
    expect(applied.gh).toContain('issue close 7');
  });

  test('an account that matches no commit is drift, and red, with no value printed', () => {
    fake('account', 'by hand');
    commit('two');
    push();
    for (const event of ['push', 'schedule', 'pull_request']) {
      const result = plan(event);
      expect(result.status).toBe(1);
      expect(result.output).toContain('module.stripe.route');
      expect(result.output + result.summary).not.toContain('secret-');
    }
  });

  test('an unknown root is refused', () => {
    expect(plan('push', 'stripe').status).toBe(2);
  });
});
