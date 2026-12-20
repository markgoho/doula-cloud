/**
 * `.claude/hooks/gate-golangci-lint-cache.sh` -- the PreToolUse gate on
 * a Bash `golangci-lint run`. It refuses two things: a run without a
 * worktree-scoped GOLANGCI_LINT_CACHE (#587), and a run by a local
 * golangci-lint that is not the version ci.yml pins (#1409). The second
 * exists because Homebrew upgrades golangci-lint on its own schedule: on
 * 2026-09-20 this machine ran 2.13.2 against CI's v2.12.2, and a local
 * lint reported findings CI did not, so no local result was evidence of
 * what CI would say.
 *
 * Each test builds a throwaway repo holding a ci.yml, puts a fake
 * `golangci-lint` on PATH that prints a chosen version, and feeds the hook
 * the same stdin payload Claude Code sends.
 */
import { afterAll, describe, expect, test } from 'bun:test';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'; // node-import:ignore: mkdtempSync/realpathSync/symlinkSync/chmodSync/rmSync; Bun has no equivalents
import { tmpdir } from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join/resolve; Bun has no path API
import { run } from '../.claude/hooks/run.ts';
import { parseJson } from './parseJson.ts';

const REPO_ROOT = path.resolve(import.meta.dir, '..');
const HOOK = path.join(
  REPO_ROOT,
  '.claude',
  'hooks',
  'gate-golangci-lint-cache.sh'
);

const CI_YML = `jobs:
  api:
    steps:
      - name: Lint
        uses: golangci/golangci-lint-action@v9
        with:
          version: v2.13.2
          working-directory: api
`;

const LINT =
  'GOLANGCI_LINT_CACHE="$(git rev-parse --show-toplevel)/api/.golangci-cache" golangci-lint run';

const fixtures: string[] = [];
afterAll(() => {
  for (const directory of fixtures)
    rmSync(directory, { recursive: true, force: true });
});

/**
A repo whose ci.yml pins v2.13.2, and a PATH whose golangci-lint says `localVersion`.
*/
function fixture(localVersion: string | null): {
  repo: string;
  env: NodeJS.ProcessEnv;
} {
  const prefix = path.join(tmpdir(), 'gate-golangci-lint-test-');
  const base = realpathSync(mkdtempSync(prefix));
  fixtures.push(base);
  const repo = path.join(base, 'repo');
  mkdirSync(path.join(repo, '.github', 'workflows'), { recursive: true });
  writeFileSync(path.join(repo, '.github', 'workflows', 'ci.yml'), CI_YML);
  expect(run(['git', 'init', '-q', repo]).ok).toBe(true);

  const bin = path.join(base, 'bin');
  mkdirSync(bin);
  if (localVersion !== null) {
    const fake = path.join(bin, 'golangci-lint');
    writeFileSync(fake, `#!/bin/sh\necho "${localVersion}"\n`);
    chmodSync(fake, 0o755);
  }
  // Only the fixture's bin plus the system dirs the hook needs (grep,
  // awk): a real golangci-lint elsewhere on the developer's PATH must not
  // answer for the fake one, or for a missing one. jq and git are linked
  // into the fixture's bin one by one, and their own directories stay off
  // PATH: Homebrew keeps jq beside the real golangci-lint, so that
  // directory on PATH made "no golangci-lint" untrue on a developer's
  // machine while CI stayed green (#1585).
  for (const tool of ['jq', 'git']) {
    const real = Bun.which(tool);
    if (real === null) throw new Error(`${tool} is not on PATH`);
    symlinkSync(real, path.join(bin, tool));
  }
  return {
    repo,
    env: {
      ...process.env,
      PATH: [bin, '/usr/bin', '/bin'].join(':'),
    },
  };
}

/**
What the hook decides for `command`, and the reason it gives if it refuses.
*/
function gate(
  command: string,
  repo: string,
  environment: NodeJS.ProcessEnv
): { decision: string; reason: string } {
  const result = run(['bash', HOOK], {
    cwd: repo,
    env: environment,
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
  });
  expect(result.exitCode).toBe(0);
  const out = parseJson<{
    hookSpecificOutput?: {
      permissionDecision?: string;
      permissionDecisionReason?: string;
    };
  }>(result.stdout || '{}').hookSpecificOutput;
  return {
    decision: out?.permissionDecision ?? 'allow',
    reason: out?.permissionDecisionReason ?? '',
  };
}

describe('the version ci.yml pins', () => {
  test('a matching local golangci-lint is allowed', () => {
    const { repo, env } = fixture('2.13.2');
    expect(gate(LINT, repo, env).decision).toBe('allow');
  });

  test('a newer local golangci-lint is refused, naming both versions', () => {
    const { repo, env } = fixture('2.14.0');
    const { decision, reason } = gate(LINT, repo, env);
    expect(decision).toBe('deny');
    expect(reason).toContain('2.14.0');
    expect(reason).toContain('2.13.2');
  });

  test('an older local golangci-lint is refused too', () => {
    const { repo, env } = fixture('2.12.2');
    expect(gate(LINT, repo, env).decision).toBe('deny');
  });

  // The case below means nothing unless the fixture's PATH really holds
  // no golangci-lint, whatever the developer's own PATH holds (#1585).
  test('the fixture PATH reaches no golangci-lint but its own fake', () => {
    const { env } = fixture(null);
    expect(Bun.which('golangci-lint', { PATH: env.PATH })).toBeNull();
  });

  test('no golangci-lint on PATH is left to fail on its own', () => {
    const { repo, env } = fixture(null);
    expect(gate(LINT, repo, env).decision).toBe('allow');
  });

  test('a command that is not `golangci-lint run` is never checked', () => {
    const { repo, env } = fixture('2.14.0');
    expect(gate('golangci-lint version', repo, env).decision).toBe('allow');
    expect(gate('go test ./...', repo, env).decision).toBe('allow');
  });
});

describe('the scoped cache (#587)', () => {
  test('a matching version without GOLANGCI_LINT_CACHE is still refused', () => {
    const { repo, env } = fixture('2.13.2');
    const { decision, reason } = gate('golangci-lint run', repo, env);
    expect(decision).toBe('deny');
    expect(reason).toContain('GOLANGCI_LINT_CACHE');
  });
});
