/**
 * `scripts/install-playwright-browser.sh` -- the retry loop for Playwright's
 * browser download (#1692), with the download stubbed.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'; // node-import:ignore: mkdtempSync/chmodSync/rmSync in synchronous helpers; Bun has no equivalents
import { tmpdir } from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { run as runChild } from '../.claude/hooks/run.ts';

const script = path.join(import.meta.dir, 'install-playwright-browser.sh');

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'playwright-browser-'));
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

function executable(name: string, body: string): string {
  const file = path.join(directory, name);
  writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(file, 0o755);
  return file;
}

/**
Runs the script against a download that passes on attempt `passesOn`.
*/
function install(passesOn: number, ...flags: string[]) {
  const log = path.join(directory, 'calls');
  const download = executable(
    'download',
    `echo "$@" >> ${log}\n[ "$(wc -l < ${log})" -ge ${passesOn} ]`
  );
  // A stand-in for coreutils `timeout`, which macOS lacks. It records the cap.
  const cap = path.join(directory, 'cap');
  const timeout = executable('timeout', `echo "$1" > ${cap}\nshift\nexec "$@"`);
  const { exitCode } = runChild(['bash', script, ...flags], {
    env: {
      ...process.env,
      DOWNLOAD_CMD: download,
      TIMEOUT_CMD: timeout,
      RETRY_SLEEP: '0',
    },
  });
  return {
    exitCode,
    calls: readFileSync(log, 'utf8').trim().split('\n'),
    cap: readFileSync(cap, 'utf8').trim(),
  };
}

describe('install-playwright-browser.sh', () => {
  test('passes on a later attempt, and stops there', () => {
    const { exitCode, calls, cap } = install(2, '--only-shell');
    expect(exitCode).toBe(0);
    expect(calls).toEqual(['--only-shell chromium', '--only-shell chromium']);
    expect(cap).toBe('120');
  });

  test('fails after the third attempt', () => {
    const { exitCode, calls } = install(4);
    expect(exitCode).toBe(1);
    expect(calls).toEqual(['chromium', 'chromium', 'chromium']);
  });
});
