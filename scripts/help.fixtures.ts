import fs from 'node:fs'; // node-import:ignore: mkdtempSync; Bun has no temp-directory API
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { runOrThrow } from '../.claude/hooks/run.ts';
import type { GitHub } from './help-marker.ts';

export const DAY = '2027-01-06';
export const sha = (digit: string) => digit.repeat(40);

export type FakeIssue = {
  number: number;
  body: string | null;
  user: { login: string } | null;
  pull_request?: object;
};

/**
A stand-in GitHub whose trunk is `trunk`, oldest first.
*/
export function fakeGitHub(issues: FakeIssue[], trunk: string[]) {
  const writes: {
    endpoint: string;
    method: string;
    input: { body: string; title?: string; labels?: string[] };
  }[] = [];
  const reads: string[] = [];
  const github: GitHub = {
    issues: (endpoint, method, input) => {
      if (method === 'GET') {
        reads.push(endpoint);
        return issues;
      }
      writes.push({
        endpoint,
        method,
        input: input as (typeof writes)[number]['input'],
      });
      return { number: 77 };
    },
    compare: (base, head) => {
      const [from = -1, to = -1] = [base, head].map((name) =>
        name === 'trunk' ? trunk.length - 1 : trunk.indexOf(name)
      );
      if (from === -1 || to === -1) return { status: 'diverged', ahead_by: 1 };
      const ahead = to - from;
      if (ahead === 0) return { status: 'identical', ahead_by: 0 };
      return {
        status: ahead > 0 ? 'ahead' : 'behind',
        ahead_by: Math.max(ahead, 0),
      };
    },
  };
  return { github, writes, reads };
}

/**
A real repository in a new folder. `commit` writes the files, or deletes one given null, and answers the commit's id.
*/
export function temporaryRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'help-test-'));
  const git = (...arguments_: string[]) =>
    runOrThrow([
      'git',
      '-C',
      root,
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      ...arguments_,
    ]);
  git('init', '--quiet', '--initial-branch=trunk');
  const write = async (files: Record<string, string | null>) => {
    for (const [file, text] of Object.entries(files)) {
      if (text === null) git('rm', '--quiet', file);
      else await Bun.write(path.join(root, file), text);
    }
  };
  const commit = async (
    message: string,
    files: Record<string, string | null>
  ) => {
    await write(files);
    git('add', '--all');
    git('commit', '--quiet', '--message', message);
    return git('rev-parse', 'HEAD').trim();
  };
  const remove = () => {
    fs.rmSync(root, { recursive: true, force: true });
  };
  return { root, git, write, commit, remove };
}
