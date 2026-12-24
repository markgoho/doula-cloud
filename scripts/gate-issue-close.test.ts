/**
 * `.claude/hooks/gate-issue-close.sh` -- the PreToolUse gate on
 * `gh issue close`. It refuses a close until a `gh issue edit --body` has
 * run for that issue, except for a trunk-red alarm, which has no boxes to
 * edit and closes on a comment instead (#4145).
 *
 * Each test builds a throwaway repo, puts a fake `gh` on PATH that answers
 * the issue lookup, and feeds the hook the payload Claude Code sends.
 */
import { afterAll, describe, expect, test } from 'bun:test';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'; // node-import:ignore: mkdtempSync/realpathSync/chmodSync/rmSync; Bun has no equivalents
import { tmpdir } from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join/resolve; Bun has no path API
import { run } from '../.claude/hooks/run.ts';
import { parseJson } from './parseJson.ts';

const HOOKS = path.resolve(import.meta.dir, '..', '.claude', 'hooks');

const MARKER = '<!-- trunk-red: .github/workflows/claims-sources.yml -->';
const ALARM = {
  labels: [{ name: 'trunk-red' }],
  body: `**CI** failed on trunk.\n\nClose it by hand once you know why.\n\n${MARKER}`,
};
const WITH_COMMENT = 'gh issue close 41 --comment "Fixed by #42"';

const fixtures: string[] = [];
afterAll(() => {
  for (const directory of fixtures)
    rmSync(directory, { recursive: true, force: true });
});

type Issue = { labels: { name: string }[]; body: string | null };

/**
A repo, and a PATH whose `gh` answers with `issue`, or fails when it is null.
*/
function fixture(issue: Issue | null) {
  const prefix = path.join(tmpdir(), 'gate-issue-close-test-');
  const base = realpathSync(mkdtempSync(prefix));
  fixtures.push(base);
  const repo = path.join(base, 'repo');
  const bin = path.join(base, 'bin');
  mkdirSync(repo);
  mkdirSync(bin);
  expect(run(['git', 'init', '-q', repo]).ok).toBe(true);

  const answer = path.join(base, 'issue.json');
  const calls = path.join(base, 'calls');
  if (issue !== null) writeFileSync(answer, JSON.stringify(issue));
  const gh = path.join(bin, 'gh');
  writeFileSync(
    gh,
    `#!/bin/sh\necho "$GH_REPO|$*" >> "${calls}"\nexec cat "${answer}"\n`
  );
  chmodSync(gh, 0o755);

  const environment = {
    ...process.env,
    GH_REPO: '',
    PATH: `${bin}:${process.env.PATH ?? ''}`,
  };
  const hook = (name: string, command: string) => {
    const result = run(['bash', path.join(HOOKS, name)], {
      cwd: repo,
      env: environment,
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
    });
    expect(result.exitCode).toBe(0);
    return result.stdout;
  };
  return {
    gate: (command: string): { decision: string; reason: string } => {
      const out = parseJson<{
        hookSpecificOutput?: {
          permissionDecision?: string;
          permissionDecisionReason?: string;
        };
      }>(hook('gate-issue-close.sh', command) || '{}').hookSpecificOutput;
      return {
        decision: out?.permissionDecision ?? 'allow',
        reason: out?.permissionDecisionReason ?? '',
      };
    },
    recordEdit: (command: string) => hook('mark-ac-verified.sh', command),
    ghCalls: () => (existsSync(calls) ? readFileSync(calls, 'utf8') : ''),
  };
}

describe('a trunk-red alarm with no acceptance boxes (#4145)', () => {
  test.each([
    WITH_COMMENT,
    "gh issue close 41 --comment='Fixed by #42'",
    'gh issue close 41 -c "Fixed by #42" --reason completed',
    'gh issue close 41 --comment "$(cat cause.md)"',
  ])('closes with a comment: %s', (command) => {
    expect(fixture(ALARM).gate(command).decision).toBe('allow');
  });

  test.each([
    'gh issue close 41',
    'gh issue close 41 --comment ""',
    'gh issue close 41 --comment " "',
    "gh issue close 41 --comment=''",
    'gh issue close 41 --comment --reason completed',
  ])('is refused without one, and asks for it: %s', (command) => {
    const { decision, reason } = fixture(ALARM).gate(command);
    expect(decision).toBe('deny');
    expect(reason).toContain('gh issue close 41 --comment');
    expect(reason).not.toContain('acceptance-criteria checkbox');
  });

  test('does not carry a second issue through with it', () => {
    const { gate } = fixture(ALARM);
    expect(gate(`${WITH_COMMENT} && gh issue close 50`).decision).toBe('deny');
  });

  test('is read from the repo the command names', () => {
    const { gate, ghCalls } = fixture(ALARM);
    gate(`${WITH_COMMENT} --repo "someone/else"`);
    expect(ghCalls()).toBe('someone/else|api repos/{owner}/{repo}/issues/41\n');
  });
});

describe('every other issue is still refused', () => {
  test.each<[string, Issue | null]>([
    ['unticked boxes', { labels: [], body: '- [ ] It works.' }],
    ['no boxes, and not an alarm', { labels: [], body: 'A thought.' }],
    ['no body', { labels: [], body: null }],
    ['an alarm with an unticked box', withBody('- [ ] Find the cause.')],
    ['an alarm with a ticked box', withBody('1. [x] Find the cause.')],
    ['an alarm with an indented box', withBody('  * [ ] Find the cause.')],
    ['the label without the marker', { ...ALARM, body: 'About the alarm.' }],
    ['the marker without the label', { ...ALARM, labels: [] }],
    ['an issue that cannot be read', null],
  ])('%s', (_name, issue) => {
    const { decision, reason } = fixture(issue).gate(WITH_COMMENT);
    expect(decision).toBe('deny');
    expect(reason).toContain('acceptance-criteria checkbox');
  });
});

describe('a recorded body edit', () => {
  test('allows one close, once, without reading the issue', () => {
    const { gate, recordEdit, ghCalls } = fixture(null);
    recordEdit('gh issue edit 41 --body-file body.md');
    expect(gate('gh issue close 41').decision).toBe('allow');
    expect(ghCalls()).toBe('');
    expect(gate('gh issue close 41').decision).toBe('deny');
  });
});

test('a command that closes no issue is never checked', () => {
  const { gate, ghCalls } = fixture(null);
  expect(gate('gh issue view 41').decision).toBe('allow');
  expect(ghCalls()).toBe('');
});

function withBody(line: string): Issue {
  return { ...ALARM, body: `${line}\n\n${MARKER}` };
}
