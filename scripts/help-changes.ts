// The commits the first read of Help's daily run goes through (#4680): which
// there are, what in each can touch what Help says, and the Flags around it.
import { runOrThrow } from '../.claude/hooks/run.ts';

const FLAGS_FILE = 'api/internal/flag/flag.go';
// Where the app's behavior and words live, without tests, made-up data and
// generated files. Help is on the site, so its own commits have nothing left.
export const PATHS = [
  'app/src',
  'app/static',
  'api',
  'site/src',
  ':!site/src/lib/help',
  ':!site/src/routes/help',
  ':!app/src/routes/style-guide',
  ':!app/src/testing',
  ':!*.spec.ts',
  ':!*.test.ts',
  ':!*_test.go',
  ':!*.fixture.ts',
  ':!*Fixture.ts',
  ':!*.expect.ts',
  ':!*/testdata/*',
  ':!*/generated/*',
  ':!*.generated.ts',
  ':!*.sum',
  ':!*.lock',
];

export type Flag = {
  key: string;
  variable: string;
  constant: string;
  about: string;
};
export type Change = {
  commit: string;
  subject: string;
  message: string;
  diff: string;
  // The Flags that exist after the commit: what is behind one is not in Help.
  flags: Flag[];
  // The Flags it removed, with every earlier commit that used one's key.
  removed: Flag[];
  earlier: { commit: string; text: string }[];
};
export type Git = (...arguments_: string[]) => string;

export const gitIn =
  (root: string): Git =>
  (...arguments_) =>
    runOrThrow(['git', '-C', root, ...arguments_]);

const lines = (text: string) => text.split('\n').filter((line) => line !== '');

function flagsAt(git: Git, commit: string): Flag[] {
  if (git('ls-tree', '--name-only', commit, '--', FLAGS_FILE) === '') return [];
  const source = git('show', `${commit}:${FLAGS_FILE}`);
  return source
    .matchAll(/\b(Key\w+)\s+Key\s*=\s*"([^"]+)"/g)
    .map(([, constant = '', key = '']) => {
      const made = new RegExp(
        String.raw`var (\w+)\s*=\s*Flag\{key: ${constant}, description: "((?:[^"\\]|\\.)*)"`
      ).exec(source);
      return {
        key,
        constant,
        variable: made?.[1] ?? '',
        about: made?.[2] ?? '',
      };
    })
    .toArray();
}

/**
A git -G pattern for a use of the Flag: its key in quotes, or its Go names.
*/
const usePattern = ({ key, constant, variable }: Flag) =>
  [
    `['"\`]${key}['"\`]`,
    `${constant}([^A-Za-z0-9_]|$)`,
    ...(variable === ''
      ? []
      : [String.raw`flag\.${variable}([^A-Za-z0-9_]|$)`]),
  ].join('|');

const show = (git: Git, commit: string) =>
  git('show', '--first-parent', '--format=', commit, '--', ...PATHS);

export function commitsBetween(git: Git, from: string, to: string): string[] {
  try {
    git('merge-base', '--is-ancestor', from, to);
  } catch {
    throw new Error(
      `${from} is not an earlier commit of ${to} here. Fetch all of trunk first.`
    );
  }
  if (flagsAt(git, to).length === 0) {
    throw new Error(
      `${FLAGS_FILE} holds no Flag this can read, so a removed one would not be seen.`
    );
  }
  return lines(
    git('rev-list', '--reverse', '--first-parent', `${from}..${to}`)
  );
}

/**
What the model reads for one commit, or null when nothing in it can touch what Help says.
*/
export function readChange(git: Git, commit: string): Change | null {
  const diff = show(git, commit);
  if (diff.trim() === '') return null;
  const flags = flagsAt(git, commit);
  const removed = flagsAt(git, `${commit}^`).filter(({ key }) =>
    flags.every((flag) => flag.key !== key)
  );
  const earlier =
    removed.length === 0
      ? []
      : lines(
          git(
            'log',
            '--first-parent',
            '--reverse',
            '--format=%H',
            `-G${removed.map((flag) => usePattern(flag)).join('|')}`,
            `${commit}^`,
            '--',
            ...PATHS
          )
        );
  const message = (each: string) =>
    git('log', '-1', '--format=%B', each).trim();
  return {
    commit,
    subject: git('log', '-1', '--format=%s', commit).trim(),
    message: message(commit),
    diff,
    flags,
    removed,
    earlier: earlier.map((each) => ({
      commit: each,
      text: `${message(each)}\n\n${show(git, each)}`,
    })),
  };
}
