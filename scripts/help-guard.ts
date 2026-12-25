#!/usr/bin/env bun
// `bun scripts/help-guard.ts [base]`: exits 1 and names each file when this
// branch touches anything outside Help's words and pictures (#4679, ADR-0087).
// The daily run calls it before it opens its pull request. It is not a CI
// rule, because a person may change Help and the app together.
//
// It reads what the branch committed since it left `base` (origin/trunk), and
// what is not committed yet.
import { runOrThrow } from '../.claude/hooks/run.ts';

export const HELP_CONTENT = 'site/src/lib/help/content/';

export const outsideHelp = (files: string[]): string[] =>
  files.filter((file) => !file.startsWith(HELP_CONTENT));

export function changedFiles(root: string, base: string): string[] {
  const git = (...arguments_: string[]) =>
    runOrThrow(['git', '-C', root, ...arguments_])
      .split('\0')
      .filter((file) => file !== '');
  // Without renames, a file moved into Help or out of it is named at both ends.
  const diff = ['diff', '--name-only', '--no-renames', '-z'];
  return [
    ...new Set([
      ...git(...diff, `${base}...HEAD`),
      ...git(...diff, 'HEAD'),
      ...git('ls-files', '--others', '--exclude-standard', '-z'),
    ]),
  ].toSorted((a, b) => a.localeCompare(b));
}

if (import.meta.main) {
  const root = runOrThrow(['git', 'rev-parse', '--show-toplevel']).trim();
  const files = changedFiles(root, process.argv[2] ?? 'origin/trunk');
  const outside = outsideHelp(files);
  if (outside.length > 0) {
    console.error(
      `This change touches files outside ${HELP_CONTENT}:\n${outside.map((file) => `- ${file}`).join('\n')}`
    );
    process.exitCode = 1;
  } else {
    console.log(`${files.length} files changed, all of them Help's.`);
  }
}
