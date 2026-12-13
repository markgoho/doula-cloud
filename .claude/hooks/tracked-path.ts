// Shared by gate-worktree-edit.ts and gate-bash-write.ts: reading a
// PreToolUse hook's stdin payload, and the worktree-boundary check both
// gates enforce identically (#573).
import path from 'node:path'; // node-import:ignore: path.resolve and path.sep; Bun has no path API
import { run } from './run.ts';

export function readStdin(): Promise<string> {
  return Bun.stdin.text();
}

export function isGitIgnored(sourceRoot: string, filePath: string): boolean {
  return run(['git', '-C', sourceRoot, 'check-ignore', '-q', filePath]).ok;
}

// True if `filePath` is a tracked path in the main checkout: not already
// under `.claude/worktrees/`, inside the checkout, and not gitignored.
export function isTrackedInMainCheckout(
  filePath: string,
  sourceRoot: string,
  worktreesRoot: string
): boolean {
  const resolvedFile = path.resolve(filePath);

  if (resolvedFile.startsWith(worktreesRoot + path.sep)) return false;
  if (!resolvedFile.startsWith(sourceRoot + path.sep)) return false;
  if (isGitIgnored(sourceRoot, resolvedFile)) return false;

  return true;
}
