/**
 * `.claude/hooks/subagent-bash-forms.ts` (#3190): the SubagentStart hook that
 * puts the Bash forms the worktree isolation accepts into a subagent's
 * context. The text comes from docs/agents/worktree-flow.md at run time, so
 * these tests read the real doc: renaming or removing the section fails here,
 * not silently in a subagent's transcript.
 */
import { describe, expect, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'; // node-import:ignore: cpSync/mkdirSync/mkdtempSync/rmSync, which Bun has no API for, in a sync helper
import { tmpdir } from 'node:os'; // node-import:ignore: os.tmpdir; Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join/resolve; Bun has no path API
import {
  buildContext,
  extractSection,
  FORMS_HEADING,
  hookOutput,
} from '../.claude/hooks/subagent-bash-forms.ts';
import { run } from '../.claude/hooks/run.ts';
import { parseJson } from './parseJson.ts';

const REPO_ROOT = path.resolve(import.meta.dir, '..');
const HOOK = path.join(REPO_ROOT, '.claude', 'hooks', 'subagent-bash-forms.ts');
const DOC = await Bun.file(
  path.join(REPO_ROOT, 'docs', 'agents', 'worktree-flow.md')
).text();

describe('the section it reads from docs/agents/worktree-flow.md', () => {
  test('the doc still has the heading the hook reads', () => {
    expect(DOC).toContain(`\n## ${FORMS_HEADING}\n`);
  });

  test('the section has a body, and it ends before the next heading', () => {
    const section = extractSection(DOC, FORMS_HEADING);
    expect(section).not.toBeNull();
    expect(section).toContain('heredoc');
    expect(section).not.toContain('\n## ');
    expect(section).not.toContain('## The procedure');
  });

  test('extractSection stops at the next level-two heading and ignores deeper ones', () => {
    const markdown =
      '# T\n\n## A\n\nbody\n\n### sub\n\nmore\n\n## B\n\nother\n';
    expect(extractSection(markdown, 'A')).toBe('body\n\n### sub\n\nmore');
  });

  test('extractSection is null for a missing heading and for an empty section', () => {
    expect(extractSection('## A\n\nx\n', 'B')).toBeNull();
    expect(extractSection('## A\n\n## B\n\nx\n', 'A')).toBeNull();
  });
});

describe('the SubagentStart output', () => {
  test('is the documented hookSpecificOutput shape, carrying the section', () => {
    const output = parseJson<{
      hookSpecificOutput: { hookEventName: string; additionalContext: string };
    }>(hookOutput(DOC) ?? '{}');
    expect(output.hookSpecificOutput.hookEventName).toBe('SubagentStart');
    const context = output.hookSpecificOutput.additionalContext;
    expect(context).toContain(extractSection(DOC, FORMS_HEADING)!);
    expect(context).toContain('never `export`');
  });

  test('is null when the section is missing', () => {
    expect(buildContext('# Doc\n\n## Other\n\nx\n')).toBeNull();
    expect(hookOutput('# Doc\n')).toBeNull();
  });
});

function runIn(documentContent: string | null) {
  const base = mkdtempSync(path.join(tmpdir(), 'subagent-forms-test-'));
  try {
    const hooks = path.join(base, '.claude', 'hooks');
    mkdirSync(hooks, { recursive: true });
    cpSync(HOOK, path.join(hooks, 'subagent-bash-forms.ts'));
    if (documentContent !== null) {
      const documents = path.join(base, 'docs', 'agents');
      mkdirSync(documents, { recursive: true });
      writeFileSync(path.join(documents, 'worktree-flow.md'), documentContent);
    }
    const result = run(['bun', path.join(hooks, 'subagent-bash-forms.ts')]);
    return { status: result.exitCode, stdout: result.stdout };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

describe('the hook script fails open', () => {
  test('a missing doc prints nothing and exits 0', () => {
    const result = runIn(null);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
  });

  test('a doc without the section prints nothing and exits 0', () => {
    const result = runIn('# Flow\n\n## The procedure\n\nsteps\n');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
  });

  test('a doc with the section prints the JSON and exits 0', () => {
    const result = runIn(
      `# Flow\n\n## ${FORMS_HEADING}\n\n- one plain command\n`
    );
    expect(result.status).toBe(0);
    expect(
      parseJson<{ hookSpecificOutput: { additionalContext: string } }>(
        result.stdout
      ).hookSpecificOutput.additionalContext
    ).toContain('one plain command');
  });
});
