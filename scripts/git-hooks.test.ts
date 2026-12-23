import { describe, expect, test } from 'bun:test';
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { readJson } from './parseJson.ts';

const hooksDirectory = path.join(import.meta.dir, 'hooks');
const preCommit = await Bun.file(
  path.join(hooksDirectory, 'pre-commit')
).text();
const prePush = await Bun.file(path.join(hooksDirectory, 'pre-push')).text();
const appDirectory = path.join(import.meta.dir, '..', 'app');
const appPackage = await readJson<{ scripts: Record<string, string> }>(
  Bun.file(path.join(appDirectory, 'package.json'))
);

const coverageCommand = 'test:unit:coverage';

describe('where the app coverage gate runs (#3189, #4256)', () => {
  test('a commit does not run it', () => {
    expect(preCommit).not.toContain(coverageCommand);
  });

  test('a commit still runs typecheck and lint on app/', () => {
    expect(preCommit).toContain('bun run --cwd app check');
    expect(preCommit).toContain('env -u GIT_DIR bun run --cwd app lint:staged');
  });

  test('a commit lints the staged tooling files from the repo root (#3736)', () => {
    expect(preCommit).toContain('env -u GIT_DIR bun run lint:staged');
  });

  test('a push does not run it either (#4256)', () => {
    expect(prePush).not.toContain('--cwd app');
    expect(prePush).not.toContain(coverageCommand);
  });

  test('a push runs the duplication check and the API message gate', () => {
    expect(prePush).toContain('bun run dupes:check || exit 1');
    expect(prePush).toContain('go -C api test ./internal/apierr/ || exit 1');
  });
});

describe('site and ops lint (#3779)', () => {
  test('a commit lints the staged site/ and ops/ files, with GIT_DIR unset', () => {
    expect(preCommit).toContain('for project in site ops');
    expect(preCommit).toContain(
      'env -u GIT_DIR bun run --cwd "$project" lint:staged'
    );
  });

  for (const project of ['site', 'ops']) {
    test(`${project}/ runs both passes on a full run and on staged files`, async () => {
      const { scripts } = (await Bun.file(
        path.join(import.meta.dir, '..', project, 'package.json')
      ).json()) as { scripts: Record<string, string> };
      expect(scripts.lint).toContain('--type-aware -c oxlint.config.ts .');
      expect(scripts.lint).toContain('-c eslint.config.js .');
      expect(scripts['lint:staged']).toContain(
        '--type-aware --staged -c oxlint.config.ts .'
      );
      expect(scripts['lint:staged']).toContain(
        '--staged -c eslint.config.js .'
      );
    });
  }
});

describe('app lint (#3732)', () => {
  const scripts = appPackage.scripts;

  test('the commit hook lints only the staged files, since bun lint keeps no cache', () => {
    expect(scripts['lint:staged']).toContain('--staged -c oxlint.config.ts .');
    expect(scripts['lint:staged']).toContain('--staged -c eslint.config.js .');
  });

  test('the full run covers both passes', () => {
    expect(scripts.lint).toContain('-c oxlint.config.ts .');
    expect(scripts.lint).toContain('-c eslint.config.js .');
  });
});
