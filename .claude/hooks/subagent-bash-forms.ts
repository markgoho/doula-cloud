#!/usr/bin/env bun
// SubagentStart hook (#3190): puts the Bash forms the worktree isolation
// accepts into a subagent's context before its first prompt.
//
// A worktree-isolated subagent otherwise learns them by being refused, which
// 467 refusals in a week of transcripts show it does repeatedly. The text is
// read at run time from the "Forms the worktree isolation accepts" section
// of docs/agents/worktree-flow.md, so the doc and the injection cannot drift.
//
// Output contract (code.claude.com/docs/en/hooks, "SubagentStart decision
// control"): `hookSpecificOutput.additionalContext` is "added to the
// subagent's context at the start of its conversation, before its first
// prompt". The event cannot block subagent creation.
//
// Fails open, always: a missing doc, a renamed heading or any other error
// prints nothing and exits 0, and the subagent starts as it did before.
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API

export const FORMS_HEADING = 'Forms the worktree isolation accepts';

const DOC_PATH = path.join(
  import.meta.dir,
  '..',
  '..',
  'docs',
  'agents',
  'worktree-flow.md'
);

// The body under `## <heading>`, up to the next `## ` heading or the end of
// the file. Null when the heading is absent or its body is empty.
export function extractSection(
  markdown: string,
  heading: string
): string | null {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  const body = (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
  return body.length > 0 ? body : null;
}

export function buildContext(markdown: string): string | null {
  const section = extractSection(markdown, FORMS_HEADING);
  if (section === null) return null;
  return [
    `Bash commands in this repo's worktree-isolated sessions are refused unless they take a form the isolation can verify. From docs/agents/worktree-flow.md, "${FORMS_HEADING}":`,
    '',
    section,
  ].join('\n');
}

export function hookOutput(markdown: string): string | null {
  const context = buildContext(markdown);
  if (context === null) return null;
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'SubagentStart',
      additionalContext: context,
    },
  });
}

if (import.meta.main) {
  try {
    const output = hookOutput(await Bun.file(DOC_PATH).text());
    if (output !== null) process.stdout.write(`${output}\n`);
  } catch {
    // fail open -- see the header
  }
}
