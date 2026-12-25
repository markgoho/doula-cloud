// The daily Help run's guard (#4679), run in a repository made for the test.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { run } from '../.claude/hooks/run.ts';
import { temporaryRepo } from './help.fixtures.ts';

const PAGE = 'site/src/lib/help/content/sections/on-call.ts';
let repo: ReturnType<typeof temporaryRepo>;

beforeEach(async () => {
  repo = temporaryRepo();
  await repo.commit('trunk', { [PAGE]: 'old', 'app/a.ts': 'a\nlong\nfile\n' });
  repo.git('checkout', '--quiet', '-b', 'help');
});
afterEach(() => {
  repo.remove();
});

const guard = () =>
  run(
    [process.execPath, path.join(import.meta.dir, 'help-guard.ts'), 'trunk'],
    {
      cwd: repo.root,
    }
  );

test("lets Help's words and pictures through", async () => {
  await repo.commit('Help', {
    [PAGE]: 'new',
    'site/src/lib/help/content/pictures/on-call/screen.webp': 'picture',
  });
  const { ok, stdout } = guard();
  expect(ok).toBe(true);
  expect(stdout).toContain('2 files changed');
});

test('names each file outside Help, committed or not', async () => {
  await repo.commit('Help and more', {
    [PAGE]: 'new',
    'site/src/lib/help/checks.ts': 'changed',
  });
  await repo.write({ 'app/a.ts': 'changed', 'notes é.md': 'left behind' });
  const { ok, stderr } = guard();
  expect(ok).toBe(false);
  expect(stderr.split('\n').filter((line) => line.startsWith('- '))).toEqual([
    '- app/a.ts',
    '- notes é.md',
    '- site/src/lib/help/checks.ts',
  ]);
});

test('names a file moved into Help at the end it left', async () => {
  repo.git('mv', 'app/a.ts', 'site/src/lib/help/content/a.ts');
  repo.git('commit', '--quiet', '--message', 'Move');
  expect(guard().stderr).toContain('- app/a.ts');
});

test('is not about what trunk took after the branch left it', async () => {
  await repo.commit('Help', { [PAGE]: 'new' });
  repo.git('checkout', '--quiet', 'trunk');
  await repo.commit('App', { 'app/b.ts': 'b' });
  repo.git('checkout', '--quiet', 'help');
  expect(guard().ok).toBe(true);
});

test('is not about what trunk took once trunk is merged in', async () => {
  await repo.commit('Help', { [PAGE]: 'new' });
  repo.git('checkout', '--quiet', 'trunk');
  await repo.commit('App', { 'app/b.ts': 'b' });
  repo.git('checkout', '--quiet', 'help');
  repo.git('merge', '--quiet', '--no-edit', 'trunk');
  expect(guard().ok).toBe(true);

  await repo.commit('More', { 'app/a.ts': 'changed' });
  expect(guard().stderr).toContain('- app/a.ts');
  expect(guard().stderr).not.toContain('- app/b.ts');
});
