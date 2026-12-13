#!/usr/bin/env bun
// WorktreeCreate hook -- fires for both EnterWorktree (payload carries
// `name`) and ExitWorktree / worktree removal (payload carries
// `worktree_path`). Modeled on cx-platform-ui's
// cx-platform-worktree-create.ts, which is the empirical source for this
// payload shape (verified against ~/Github/cx-platform-ui/.claude/settings.local.json).
import fs from 'node:fs'; // node-import:ignore: mkdirSync and existsSync on a directory; Bun.file().exists() is files only and Bun has no mkdir
import path from 'node:path'; // node-import:ignore: path.join/resolve/sep; Bun has no path API
import { syncTrunkToOrigin } from './sync-trunk.ts';
import {
  provisionWorktree,
  WORKTREES_ROOT_PATH,
  SOURCE_ROOT_PATH,
} from './worktree-provision.ts';

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function getString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function getNestedString(payload: JsonObject, key: string): string | null {
  const direct = getString(payload[key]);
  if (direct) return direct;
  for (const nestedKey of [
    'hookSpecificInput',
    'input',
    'payload',
    'context',
  ]) {
    const nested = asObject(payload[nestedKey]);
    if (!nested) continue;
    const value = getString(nested[key]);
    if (value) return value;
  }
  return null;
}

function sanitizeSlug(value: string): string {
  return value
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function log(message: string): void {
  process.stderr.write(`worktree-create: ${message}\n`);
}

function runGit(args: string[]): string {
  const result = Bun.spawnSync(['git', '-C', SOURCE_ROOT_PATH, ...args], {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (!result.success) {
    throw new Error(
      `Command failed: git ${args.join(' ')}\n${result.stderr.toString()}`
    );
  }
  return result.stdout.toString().trim();
}

function branchExists(branch: string): boolean {
  try {
    runGit(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
}

async function createWorktree(name: string): Promise<string> {
  const slug = sanitizeSlug(name);
  if (!slug) throw new Error('missing usable worktree name');

  fs.mkdirSync(WORKTREES_ROOT_PATH, { recursive: true });
  const worktreePath = path.join(WORKTREES_ROOT_PATH, slug);

  if (path.resolve(worktreePath) === SOURCE_ROOT_PATH) {
    throw new Error('refusing to treat source repo as worktree');
  }

  const createdHere = !fs.existsSync(worktreePath);
  // `git worktree add <path>` checks out an existing branch named for the
  // directory rather than refusing, so only a branch absent beforehand is
  // ours to delete.
  const newBranch = createdHere && !branchExists(slug);
  if (createdHere) {
    runGit(['worktree', 'add', worktreePath]);
  }

  try {
    await provisionWorktree(worktreePath);
  } catch (error) {
    if (createdHere) discardNewWorktree(worktreePath, newBranch ? slug : null);
    throw error;
  }
  return worktreePath;
}

// A spawn that fails after `git worktree add` must leave nothing behind: a
// half-made worktree has no `.port-offset` and no owner record, so it holds
// no slot, yet it looks like a holder to anyone counting directories and
// costs a checkout's disk (#3192). Only ever called for a path this
// invocation created, so there is nothing in it but what provisioning wrote;
// a worktree that existed beforehand takes the other branch of createWorktree
// and is never reached.
function discardNewWorktree(worktreePath: string, branch: string | null): void {
  try {
    runGit(['worktree', 'remove', '--force', worktreePath]);
  } catch (error) {
    log(
      `could not remove the failed worktree ${worktreePath}: ${error instanceof Error ? error.message : String(error)}`
    );
    return;
  }
  if (branch === null) return;
  try {
    runGit(['branch', '-D', branch]);
  } catch {
    // already gone
  }
}

function removeWorktree(worktreePathInput: string): void {
  const worktreePath = path.resolve(worktreePathInput);
  if (!worktreePath.startsWith(`${WORKTREES_ROOT_PATH}${path.sep}`)) {
    throw new Error(`refusing to remove unmanaged worktree: ${worktreePath}`);
  }
  if (!fs.existsSync(worktreePath)) {
    log(`worktree already removed: ${worktreePath}`);
    return;
  }
  runGit(['worktree', 'remove', worktreePath]);

  // This is the moment this repo's flow actually produces: a worktree
  // just landed via its PR and ExitWorktree is putting the session back
  // on trunk (docs/agents/worktree-flow.md). The commit that PR just
  // added should already be here, not wait for the next SessionStart.
  syncTrunkToOrigin(SOURCE_ROOT_PATH);
}

async function main(): Promise<void> {
  const raw = await Bun.stdin.text();
  let payload: JsonObject = {};

  if (raw.trim()) {
    try {
      payload = asObject(JSON.parse(raw)) ?? {};
    } catch {
      throw new Error('received non-JSON hook payload');
    }
  }

  const worktreePath = getNestedString(payload, 'worktree_path');
  if (worktreePath) {
    removeWorktree(worktreePath);
    return;
  }

  const name = getNestedString(payload, 'name');
  if (!name) throw new Error('missing worktree name');

  const createdPath = await createWorktree(name);
  process.stdout.write(`${createdPath}\n`);
}

main().catch((error) => {
  log(`failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
