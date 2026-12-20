#!/usr/bin/env bun
// Re-record a worktree's owner when a session enters it without
// provisioning (#1212). Registered on PostToolUse `EnterWorktree` (a
// worktree entered by `path`) and on `Stop` (the backstop for a plain
// `cd`, once per turn).
//
// provisionWorktree() claims a worktree when it is created, but a session
// that resumes one later -- `EnterWorktree path:`, or `cd` -- runs no
// provisioning. The marker then still names the session that died, the
// owner reads `gone`, and `gone` is the one state that lets the pruner
// reap a clean worktree with no commits of its own. This hands the claim
// to the session actually working there. claimWorktree() leaves another
// live owner's claim alone, so this can only ever take over a dead one.
//
// Only a worktree under `.claude/worktrees/` is claimed -- never the main
// checkout. Fails open, always: it decides nothing about the tool call or
// the turn, and a crash here must never block either.
import { run } from './run.ts';
import { claimWorktree } from './worktree-owner.ts';

function worktreeRootOf(directory: string): string | null {
  const result = run(['git', '-C', directory, 'rev-parse', '--show-toplevel']);
  if (!result.ok) return null;
  const top = result.stdout.trim();
  return top.includes('/.claude/worktrees/') ? top : null;
}

async function main(): Promise<void> {
  let payload: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(await Bun.stdin.text());
    if (typeof parsed === 'object' && parsed !== null) {
      payload = parsed as Record<string, unknown>;
    }
  } catch {
    // no payload -- fall back to where the hook runs
  }
  const toolInput = payload['tool_input'] as
    Record<string, unknown> | undefined;
  const target =
    (typeof toolInput?.['path'] === 'string' && toolInput['path']) ||
    (typeof payload['cwd'] === 'string' && payload['cwd']) ||
    process.cwd();

  const root = worktreeRootOf(target);
  if (root) claimWorktree(root);
}

try {
  await main();
} catch {
  // fail open -- see the header
}
