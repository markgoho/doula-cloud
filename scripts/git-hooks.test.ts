import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const hooksDir = path.join(import.meta.dir, 'hooks');
const preCommit = readFileSync(path.join(hooksDir, 'pre-commit'), 'utf8');
const prePush = readFileSync(path.join(hooksDir, 'pre-push'), 'utf8');

const coverageCommand = 'test:unit:coverage';

describe('where the app coverage gate runs (#3189)', () => {
  test('a commit does not run it', () => {
    expect(preCommit).not.toContain(coverageCommand);
  });

  test('a commit still runs typecheck and lint on app/', () => {
    expect(preCommit).toContain('bun run --cwd app check');
    expect(preCommit).toContain('bun run --cwd app lint');
  });

  test('a push runs it under gate-lock, resolved from $0 with a -f guard', () => {
    expect(prePush).toContain('gate_lock="$(dirname "$0")/../gate-lock.ts"');
    expect(prePush).toContain('if [ -f "$gate_lock" ]');
    expect(prePush).toContain(
      `bun "$gate_lock" -- bun run --cwd app ${coverageCommand}`
    );
  });

  test('a push runs it only when the branch changes app/ against origin/trunk', () => {
    expect(prePush).toContain(
      "git diff --name-only origin/trunk...HEAD -- 'app/*'"
    );
    expect(prePush).toContain('if [ -n "$changed_app" ]');
  });
});

describe('the ESLint cache (#3189)', () => {
  const appDir = path.join(import.meta.dir, '..', 'app');
  const lint = JSON.parse(
    readFileSync(path.join(appDir, 'package.json'), 'utf8')
  ).scripts.lint as string;

  test('the lint script caches by content in a file inside app/', () => {
    expect(lint).toContain('--cache ');
    expect(lint).toContain('--cache-strategy content');
    expect(lint).toContain('--cache-location .eslintcache');
  });

  test('git ignores the cache file', () => {
    expect(readFileSync(path.join(appDir, '.gitignore'), 'utf8')).toContain(
      '.eslintcache'
    );
  });
});
