#!/usr/bin/env bun
// Shared provisioning logic for a doula-cloud worktree. Called from two
// places: worktree-create.ts (the WorktreeCreate hook, for EnterWorktree)
// and the PostToolUse Bash fallback matching `git worktree add` (so a
// worktree created by hand gets the same treatment). Every step here is
// idempotent -- safe to re-run on a worktree that already exists, which is
// exactly what the fallback path does on every `git worktree add`.
//
// Modeled on cx-platform-ui's cx-platform-worktree-create.ts /
// cx-platform-post-tool-use.ts, but kept in-repo (not
// ~/.claude/hooks/) so it is portable and reviewable rather than pinned to
// one machine's absolute paths.
import fs from 'node:fs'; // node-import:ignore: readdirSync/lstatSync/symlinkSync/readlinkSync/unlinkSync/copyFileSync/mkdirSync and existsSync on directories in exported sync functions; Bun has no equivalents
import path from 'node:path'; // node-import:ignore: path.join/resolve/dirname/isAbsolute; Bun has no path API
import { BASE_PORTS, MAX_PORT_OFFSET, portShift } from '../../app/e2e/ports.ts';
import { readWorktreeOffsets } from './worktree-offsets.ts';
import { claimWorktree } from './worktree-owner.ts';
import { runOrThrow } from './run.ts';
import { findMainCheckoutRoot } from './worktree-root.ts';

const SOURCE_ROOT = findMainCheckoutRoot(import.meta.dir);
const SOURCE_APP_ENV_LOCAL = path.join(SOURCE_ROOT, 'app', '.env.local');
const SOURCE_NODE_MODULES = path.join(SOURCE_ROOT, 'node_modules');
const WORKTREES_ROOT = path.join(SOURCE_ROOT, '.claude', 'worktrees');

function log(message: string): void {
  process.stderr.write(`worktree-provision: ${message}\n`);
}

function runGit(arguments_: string[], cwd = SOURCE_ROOT): string {
  return runOrThrow(['git', '-C', cwd, ...arguments_]).trim();
}

function ensureAppEnvironmentLocal(worktreePath: string): string | null {
  if (!fs.existsSync(SOURCE_APP_ENV_LOCAL)) {
    return 'app/.env.local missing from main checkout -- see docs/environment.md (scripts/stripe-setup.sh)';
  }
  const target = path.join(worktreePath, 'app', '.env.local');
  if (fs.existsSync(target)) return 'left existing app/.env.local';
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(SOURCE_APP_ENV_LOCAL, target);
  return 'copied app/.env.local';
}

// A symlink pointing anywhere other than the canonical source path --
// including the SAME directory via a different path case (e.g.
// /Users/mgoho/github vs /Users/mgoho/Github on case-insensitive macOS) --
// breaks Vitest/Vite realpath-based module resolution. Repoint it. Safe:
// unlinking a symlink never touches the real node_modules it pointed at.
function ensureSymlink(target: string, source: string): string {
  if (!fs.existsSync(source))
    return `left node_modules unlinked (no ${source})`;

  if (!fs.existsSync(target)) {
    fs.symlinkSync(source, target, 'junction');
    return 'symlinked node_modules';
  }

  try {
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink()) {
      const current = fs.readlinkSync(target);
      if (current === source) return 'left existing node_modules symlink';
      fs.unlinkSync(target);
      fs.symlinkSync(source, target, 'junction');
      return `repaired node_modules symlink (was ${current})`;
    }
  } catch {
    // fall through
  }

  return 'left existing node_modules (real directory)';
}

// Every top-level sibling package that declares @sveltejs/kit as a
// dependency -- the packages that need the same "always a real install,
// never a symlink" treatment app/ gets (see ensureNodeModulesReal below).
// Detected by scanning rather than a hand-maintained list, so a third
// SvelteKit package (or a renamed one) needs no update here (#950).
export function sveltekitPackages(root: string): string[] {
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !entry.name.startsWith('.') &&
        entry.name !== 'node_modules'
    )
    .map((entry) => entry.name)
    .filter((name) => hasSveltekit(path.join(root, name, 'package.json')))
    .toSorted((a, b) => a.localeCompare(b));
}

function hasSveltekit(packageJsonPath: string): boolean {
  if (!fs.existsSync(packageJsonPath)) return false;
  try {
    const package_ = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return Boolean(
      package_.dependencies?.['@sveltejs/kit'] ||
      package_.devDependencies?.['@sveltejs/kit']
    );
  } catch {
    return false;
  }
}

// The trunk-diff pathspec that decides whether any sibling package's own
// dependencies changed -- root's manifest pair plus each SvelteKit
// package's own. One shared list keeps root and every sibling on one
// diff, so "changed" means the same thing everywhere it's used.
export function dependencyManifestPaths(packages: string[]): string[] {
  return [
    'package.json',
    'bun.lock',
    ...packages.flatMap((name) => [`${name}/package.json`, `${name}/bun.lock`]),
  ];
}

// If the worktree's branch touches a dependency manifest relative to
// trunk, a live symlink into main's node_modules would be wrong for it --
// remove the symlink and do a real install instead. Re-checked on every
// provision (not just create), so a branch that adds a dependency later
// gets re-provisioned on its next `git worktree add` / EnterWorktree.
export function haveDependencyManifestsChanged(
  worktreePath: string,
  packages: string[]
): boolean {
  try {
    const diff = runGit(
      [
        'diff',
        '--name-only',
        'trunk...HEAD',
        '--',
        ...dependencyManifestPaths(packages),
      ],
      worktreePath
    );
    return diff.trim().length > 0;
  } catch {
    return false;
  }
}

// Removes `target` if it's a symlink, so a real install never writes
// through it into whatever it points at. No-op if `target` doesn't exist
// or isn't a symlink.
export function unlinkIfSymlink(target: string): void {
  try {
    if (fs.lstatSync(target).isSymbolicLink()) fs.unlinkSync(target);
  } catch {
    // nothing to unlink
  }
}

function installReal(
  worktreePath: string,
  subdir: string,
  reason: string,
  messages: string[]
): void {
  const cwd = subdir === '.' ? worktreePath : path.join(worktreePath, subdir);
  // Never run bun install through a live symlink -- it would mutate
  // main's node_modules for every worktree sharing it at once.
  unlinkIfSymlink(path.join(cwd, 'node_modules'));
  const install = Bun.spawnSync(['bun', 'install'], {
    cwd,
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (!install.success) {
    throw new Error(`bun install failed in ${cwd} (exit ${install.exitCode})`);
  }
  const label = subdir === '.' ? '' : `${subdir}/`;
  messages.push(`${label}node_modules: real bun install (${reason})`);
}

// Every sibling SvelteKit package's node_modules is ALWAYS a real install,
// never symlinked -- unlike root. SvelteKit 3 writes generated
// per-checkout state into it (node_modules/$app/tsconfig.json,
// node_modules/$app/types; Vite's .vite-temp/ too), and TypeScript
// resolves that tsconfig's own location via its REAL path before applying
// its `rootDirs` entries. Through a symlink, every worktree's rootDirs
// collapses onto whichever checkout that package's node_modules physically
// lives in, breaking `./$types` imports project-wide -- confirmed
// empirically for app/: reproduces on a bare trunk checkout with zero
// other changes, in every symlinked worktree, absent under a real install
// (which is what CI already does, and CI is green). gcp-dashboard/ is on
// the same SvelteKit 3 line, so it gets the same treatment
// (#950), and so does any future sibling sveltekitPackages() finds. A
// live symlink here is also a write hazard independent of that bug:
// svelte-kit sync mutates node_modules/$app/* in place, so two worktrees
// sharing a symlinked node_modules would clobber each other's generated
// state, not just serve a stale read.
// `install` defaults to the real installReal (which shells out to `bun
// install`) but is a parameter -- like chooseOffset's injected port
// probe above -- so this function's branching (leave-alone vs. reinstall)
// is unit-testable without actually running an install.
export function ensureNodeModulesReal(
  worktreePath: string,
  subdir: string,
  hasChanged: boolean,
  messages: string[],
  install: typeof installReal = installReal
): void {
  const target = path.join(worktreePath, subdir, 'node_modules');
  let isSymlink = false;
  try {
    isSymlink = fs.lstatSync(target).isSymbolicLink();
  } catch {
    // doesn't exist yet -- install below creates it
  }
  if (!isSymlink && !hasChanged && fs.existsSync(target)) {
    messages.push(`left existing ${subdir}/node_modules (real install)`);
    return;
  }
  install(
    worktreePath,
    subdir,
    hasChanged ? 'dependency manifest changed' : 'always real, see comment',
    messages
  );
}

function ensureNodeModules(worktreePath: string, messages: string[]): void {
  const packages = sveltekitPackages(worktreePath);
  const hasChanged = haveDependencyManifestsChanged(worktreePath, packages);

  // Root: nothing generates per-checkout state into it, so a symlink is
  // safe and saves the disk -- unless this branch's own dependencies
  // changed, in which case it needs its own real install.
  if (hasChanged) {
    installReal(worktreePath, '.', 'dependency manifest changed', messages);
  } else {
    messages.push(
      ensureSymlink(
        path.join(worktreePath, 'node_modules'),
        SOURCE_NODE_MODULES
      )
    );
  }

  for (const package_ of packages) {
    ensureNodeModulesReal(worktreePath, package_, hasChanged, messages);
  }
}

// Every offset a worktree already holds, live or not: provisioning must
// never hand out an offset another directory carries, however quiet that
// directory has gone. (e2e-stack-reap.ts reads the same scan and does
// apply a quiet test, because it is deciding something else -- whether a
// running container still has a session behind it.)
function livePortOffsets(): Set<number> {
  return new Set(
    readWorktreeOffsets(WORKTREES_ROOT).map((worktree) => worktree.offset)
  );
}

// Every port an offset would bind. BASE_PORTS comes from app/e2e/ports.ts,
// the single source of truth for the local stack's ports -- a second copy
// of the list here is exactly how the two drift apart.
export function portsForOffset(offset: number): number[] {
  return BASE_PORTS.map((base) => base + portShift(offset));
}

// True when nothing on this machine is already listening on `port`.
// Binding it is the only honest test: lsof may not be installed, and a
// port can be held by a process this user cannot see.
function checkPortFree(port: number): Promise<boolean> {
  try {
    const listener = Bun.listen({
      hostname: '127.0.0.1',
      port,
      socket: { data() {} },
    });
    listener.stop(true);
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

export interface OffsetChoice {
  offset: number;
  // One `offset N (port P in use)` note per offset passed over, so the
  // reason an offset was skipped is visible where it happened rather
  // than surfacing later as an unexplained bind failure in startStack.
  skipped: string[];
}

// Pure but for the injected port check, so the decision is unit-testable
// without binding real ports. Claimed offsets belong to another live
// worktree; blocked ones are free to claim but unusable right now.
type PortProbe = (port: number) => Promise<boolean>;

async function firstBusyPort(
  offset: number,
  canBind: PortProbe
): Promise<number | null> {
  for (const port of portsForOffset(offset)) {
    if (!(await canBind(port))) return port;
  }
  return null;
}

export async function chooseOffset(
  claimed: Set<number>,
  canBind: PortProbe
): Promise<OffsetChoice> {
  const skipped: string[] = [];
  for (let offset = 1; offset <= MAX_PORT_OFFSET; offset++) {
    if (claimed.has(offset)) continue;
    const busy = await firstBusyPort(offset, canBind);
    if (busy === null) return { offset, skipped };
    skipped.push(`offset ${offset} (port ${busy} in use)`);
  }
  throw new Error(
    `no usable port offset: ${claimed.size} of ${MAX_PORT_OFFSET} claimed by live worktrees` +
      (skipped.length > 0 ? `, and ${skipped.join(', ')}` : '') +
      `. Prune stale worktrees (worktree-prune.ts --dry-run), or free the ports above.`
  );
}

async function ensurePortOffset(
  worktreePath: string,
  messages: string[]
): Promise<void> {
  const offsetFile = path.join(worktreePath, '.port-offset');
  if (fs.existsSync(offsetFile)) {
    messages.push(
      `left existing port offset (${fs.readFileSync(offsetFile, 'utf8').trim()})`
    );
    return;
  }

  const { offset, skipped } = await chooseOffset(
    livePortOffsets(),
    checkPortFree
  );
  fs.writeFileSync(offsetFile, `${offset}\n`);
  if (skipped.length > 0) messages.push(`skipped ${skipped.join(', ')}`);
  messages.push(`assigned port offset ${offset}`);
}

export async function provisionWorktree(worktreePath: string): Promise<void> {
  const messages: string[] = [];
  const environmentMessage = ensureAppEnvironmentLocal(worktreePath);
  if (environmentMessage) messages.push(environmentMessage);
  ensureNodeModules(worktreePath, messages);
  await ensurePortOffset(worktreePath, messages);
  // Who is working in here, so nothing removes it while they are (#1212).
  messages.push(claimWorktree(worktreePath));
  log(messages.join('; '));
}

export const WORKTREES_ROOT_PATH = WORKTREES_ROOT;
export const SOURCE_ROOT_PATH = SOURCE_ROOT;

// Below: standalone entry point when this file is run directly as a
// PostToolUse hook on Bash -- the fallback for a worktree created by hand
// (`git worktree add ...`) rather than through EnterWorktree, so it gets
// the same env/node_modules/port-offset treatment. worktree-create.ts
// (the WorktreeCreate hook) imports provisionWorktree() above instead of
// running this entry point.
function extractWorktreeAddPath(command: string): string | null {
  const tokens = command.trim().split(/\s+/);
  let index = 0;
  while (index < tokens.length && tokens[index] !== 'worktree') index++;
  index++; // skip 'worktree'
  while (index < tokens.length && tokens[index] !== 'add') index++;
  index++; // skip 'add'

  const flagsWithValue = new Set(['-b', '-B', '--reason', '--lock-reason']);
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break; // i has walked off the end of tokens
    if (flagsWithValue.has(token)) {
      index += 2;
    } else if (token.startsWith('-')) {
      index++;
    } else {
      return token;
    }
  }
  return null;
}

async function runAsPostToolUseHook(): Promise<void> {
  const raw = await Bun.stdin.text();
  let payload: Record<string, unknown> = {};
  if (raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      process.exit(0);
    }
  }

  if (payload['tool_name'] !== 'Bash') process.exit(0);
  const toolInput = payload['tool_input'];
  if (typeof toolInput !== 'object' || toolInput === null) process.exit(0);
  const command = (toolInput as Record<string, unknown>)['command'];
  if (
    typeof command !== 'string' ||
    !/\bgit\b[\s\S]*\bworktree\s+add\b/.test(command)
  )
    process.exit(0);

  const rawPath = extractWorktreeAddPath(command);
  if (!rawPath) {
    log('could not extract worktree path from command');
    process.exit(0);
  }
  const worktreePath = path.isAbsolute(rawPath)
    ? rawPath
    : path.resolve(SOURCE_ROOT, rawPath);
  if (!fs.existsSync(worktreePath)) {
    log(`worktree path not found: ${worktreePath}`);
    process.exit(0);
  }

  await provisionWorktree(worktreePath);
}

if (import.meta.main) {
  try {
    await runAsPostToolUseHook();
  } catch (error) {
    log(
      `PostToolUse fallback failed: ${error instanceof Error ? error.message : String(error)}`
    );
    process.exit(0);
  }
}
