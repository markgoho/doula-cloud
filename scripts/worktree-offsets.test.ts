import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync, mkdirSync, writeFileSync and rmSync; Bun has no sync file API
import os from 'node:os'; // node-import:ignore: os.tmpdir; Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { readWorktreeOffsets } from '../.claude/hooks/worktree-offsets.ts';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'worktree-offsets-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function writeOffset(name: string, content: string): void {
  fs.mkdirSync(path.join(root, name));
  fs.writeFileSync(path.join(root, name, '.port-offset'), content);
}

describe('readWorktreeOffsets', () => {
  // ensurePortOffset (worktree-provision.ts) writes `${offset}\n` and nothing else.
  test.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12])(
    'reads %i from the line provisioning writes, as parseInt did',
    (offset) => {
      writeOffset('worktree', `${offset}\n`);

      expect(readWorktreeOffsets(root)).toEqual([
        { path: path.join(root, 'worktree'), offset },
      ]);
    }
  );

  test('leaves out a file with no integer in it', () => {
    writeOffset('empty', '');
    writeOffset('blank', '\n');
    writeOffset('word', 'abc\n');
    writeOffset('good', '4\n');

    expect(readWorktreeOffsets(root)).toEqual([
      { path: path.join(root, 'good'), offset: 4 },
    ]);
  });

  test('leaves out a worktree with no offset file', () => {
    fs.mkdirSync(path.join(root, 'unprovisioned'));

    expect(readWorktreeOffsets(root)).toEqual([]);
  });

  test('returns nothing when the directory is missing', () => {
    expect(readWorktreeOffsets(path.join(root, 'missing'))).toEqual([]);
  });
});
