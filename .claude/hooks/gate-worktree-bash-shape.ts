#!/usr/bin/env bun
// PreToolUse gate on Bash (#1678): refuses the command shapes that Claude
// Code's own worktree isolation refuses as "too complex to verify that it
// stays inside the worktree", and names the form that passes.
//
// The harness's refusal text says nothing about what would pass, so each
// refusal used to cost one to three calls and a rewrite. This hook runs
// first and says what to write instead -- the same shape as
// gate-gh-run-watch.sh, which agents followed every time. It only nudges:
// the harness is still the boundary, so this hook fails open on anything
// it cannot read.
//
// The shapes apply only in a worktree-isolated session, recognized the way
// worktree-claim.ts and gate-worktree-cleanup.ts recognize one: the
// session's cwd is under `.claude/worktrees/`. `gh pr create --fill` is
// refused everywhere, because it copies a hard-wrapped commit body into the
// PR body wherever it runs.
//
// It is a textual scanner, not a shell parser. Quoted text is blanked
// before the shape checks run, so a shape named inside a quoted argument (a
// commit message, a grep pattern) is not a match.
import path from 'node:path'; // node-import:ignore: path.sep; Bun has no path API
import { maskQuotes } from './shell-quotes.ts';
import { readStdin } from './tracked-path.ts';

interface Stage {
  start: number;
  end: number;
}

// Replaces every character inside a single- or double-quoted span with `_`,
// keeping the quote characters and the length, so offsets into the masked
// text are offsets into the raw text too, and a quoted argument stays one
// word. A `$(...)` inside double quotes stays visible: the shell runs it, so
// `git commit -m "$(cat <<'EOF' ...` still shows its heredoc. `$((1<<n))` is
// arithmetic, where `<<` is a shift, so its text is blanked too.
const ARITHMETIC = /\$\(\((?:[^()]|\([^()]*\))*\)\)/g;

function maskQuoted(command: string): string {
  return maskQuotes(
    command,
    (quoted) => '_'.repeat(quoted.length),
    true
  ).replaceAll(ARITHMETIC, (text) => '_'.repeat(text.length));
}

// The list and pipeline stages of the masked command, as offsets.
function stages(masked: string): Stage[] {
  const result: Stage[] = [];
  const separator = /\r?\n|;|\|\||\||&&|&/g;
  let start = 0;
  let match: RegExpExecArray | null;

  while ((match = separator.exec(masked))) {
    result.push({ start, end: match.index });
    start = separator.lastIndex;
  }
  result.push({ start, end: masked.length });

  return result;
}

// The words of a stage, after any leading `(`/`{` and `X=value` assignments.
function commandWords(text: string): string[] {
  const words = text.replace(/^[\s(){]*/, '').match(/\S+/g) ?? [];
  while (words.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0] ?? ''))
    words.shift();
  return words;
}

// The options of `git` that come before its subcommand and take the next
// word as their value.
const GIT_VALUE_OPTIONS = new Set([
  '-c',
  '--config-env',
  '--exec-path',
  '--git-dir',
  '--namespace',
  '--super-prefix',
  '--work-tree',
]);

// True when `-C` is among git's own options, wherever it stands there:
// `git --no-pager -C <path> log`. A `-C` after the subcommand is that
// subcommand's (`git commit -C HEAD`).
function hasGitDirectoryOption(words: string[]): boolean {
  for (let index = 1; index < words.length; index++) {
    const word = words[index] ?? '';
    if (word === '-C') return true;
    if (!word.startsWith('-')) return false;
    if (GIT_VALUE_OPTIONS.has(word)) index++;
  }
  return false;
}

// The words of a `gh` command without its `-R <repo>`, which may stand
// before the command, inside it or after it.
function withoutRepoOption(words: string[]): string[] {
  return words.filter(
    (word, index) =>
      !/^(-R|--repo(=|$))/.test(word) &&
      !/^(-R|--repo)$/.test(words[index - 1] ?? '')
  );
}

// Read on the masked text, where a quoted delimiter (`<<'EOF'`) is left as
// its opening quote; `<<<` is a here-string, not a heredoc.
const HEREDOC = /(^|[^<])<<-?\s*['"A-Za-z_\\]/;
// The flag is found on the masked text, so a `--jq` quoted inside another
// argument is text; its filter is then read from the raw text at the same
// offset.
const JQ_FLAG = /(?:^|\s)(?:--jq|-q)(?:=|\s+)/g;
const QUOTED_FILTER = /^('[^']*'|"(?:[^"\\]|\\.)*")/;
const TITLE_FLAG = /(?:^|\s)(?:--title|-t)(?:=|\s+)/g;
const TITLE_WITH_APOSTROPHE = /^("[^"]*'|'[^']*'\\'')/;
const FILL = /^(--fill(-first|-verbose)?|-f)(=.*)?$/;

export const MESSAGES = {
  heredoc:
    'A heredoc (`<<EOF`): write the content to a file with the Write tool, then run the command on the file (`git commit -F <file>`, `gh pr create --body-file <file>`, or for a script `python3 -I <file>`).',
  export:
    '`export X=...`: put the variable inline on the command that needs it, `X=value cmd`.',
  jq: 'A `--jq` filter with a `\\(...)` string template or a `{...}` object: join plain paths instead, `--jq \'.a + " " + .b\'` (`(.n | tostring)` for a number).',
  git: '`git -C <path>` or `cd <dir> && git ...`: run git in a separate call of its own. The Bash tool already starts in the worktree; name any other path absolutely.',
  title:
    'A `gh pr create` title with an apostrophe: leave the apostrophe out ("the Clients list", not "the Client\'s list"). To keep it, write `{"title": "..."}` to a file, create the PR without it, then run `gh api --method PATCH repos/markgoho/doula-cloud/pulls/<PR> --input <file>`.',
  sleep:
    '`sleep N` followed by a command: wait in a background call, `until <check>; do sleep N; done`, or poll with separate repeated calls.',
  fill: '`gh pr create --fill` copies the hard-wrapped commit body into the PR body. Write the body as unwrapped prose to a file with the Write tool and pass it with `gh pr create --title "..." --body-file <file>`.',
} as const;

export type Shape = keyof typeof MESSAGES;

export function isInWorktree(cwd: string): boolean {
  return path
    .resolve(cwd)
    .includes(`${path.sep}.claude${path.sep}worktrees${path.sep}`);
}

// Every shape the command has. `isWorktree` decides whether the
// isolation-only shapes are checked at all.
export function shapesOf(command: string, isWorktree: boolean): Shape[] {
  const masked = maskQuoted(command);
  const all = stages(masked).map((stage) => ({
    raw: command.slice(stage.start, stage.end),
    text: masked.slice(stage.start, stage.end),
    words: commandWords(masked.slice(stage.start, stage.end)),
  }));
  const found = new Set<Shape>();

  for (const { raw, text, words } of all) {
    if (words[0] !== 'gh') continue;
    const [, group, action, ...rest] = withoutRepoOption(words);
    if (group !== 'pr' || action !== 'create') continue;
    if (rest.some((word) => FILL.test(word))) found.add('fill');
    if (!isWorktree) continue;
    for (const flag of text.matchAll(TITLE_FLAG)) {
      const title = raw.slice(flag.index + flag[0].length);
      if (TITLE_WITH_APOSTROPHE.test(title)) found.add('title');
    }
  }

  if (!isWorktree) return [...found];

  if (HEREDOC.test(masked)) found.add('heredoc');

  let isSawCd = false;
  const nonEmpty = all.filter(({ words }) => words.length > 0);
  for (const [index, { raw, text, words }] of nonEmpty.entries()) {
    const verb = words[0];

    if (verb === 'export' && words.slice(1).some((word) => word.includes('=')))
      found.add('export');

    if (verb === 'git' && (isSawCd || hasGitDirectoryOption(words)))
      found.add('git');
    if (verb === 'cd') isSawCd = true;
    else if (verb === 'gh') {
      for (const flag of text.matchAll(JQ_FLAG)) {
        const offset = flag.index + flag[0].length;
        const filter = QUOTED_FILTER.exec(raw.slice(offset))?.[1] ?? '';
        if (/\\\(|\{/.test(filter)) found.add('jq');
      }
    }

    if (
      index === 0 &&
      verb === 'sleep' &&
      /^\d+(\.\d+)?[smhd]?$/.test(words[1] ?? '') &&
      nonEmpty.length > 1
    )
      found.add('sleep');
  }

  return [...found];
}

export function refusal(shapes: Shape[]): string {
  return [
    'Worktree isolation refuses this command shape as "too complex to verify", and its own message does not say what passes. Use the form that passes:',
    ...shapes.map((shape) => `- ${MESSAGES[shape]}`),
    'See docs/agents/worktree-flow.md.',
  ].join('\n');
}

async function main(): Promise<void> {
  const payload = JSON.parse((await readStdin()) || '{}') as Record<
    string,
    unknown
  >;
  const toolInput = payload['tool_input'] as Record<string, unknown> | null;
  const command = toolInput?.['command'];
  if (typeof command !== 'string' || payload['tool_name'] !== 'Bash') return;

  const cwd =
    typeof payload['cwd'] === 'string' && payload['cwd']
      ? payload['cwd']
      : process.cwd();
  const shapes = shapesOf(command, isInWorktree(cwd));
  if (shapes.length === 0) return;

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: refusal(shapes),
      },
    })
  );
}

// Fail open: this hook is a nudge in front of the harness's own refusal,
// so a hook that cannot run must never block a command.
if (import.meta.main) {
  try {
    await main();
  } catch {
    process.exitCode = 0;
  }
}
