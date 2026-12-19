/**
 * `scripts/firebase-tools.sh` -- the one way a workflow runs
 * `firebase-tools` (#1624): the root `bun.lock` pin, a version line, and
 * for a deploy up to three attempts.
 *
 * Everything that matters here is a property of a real process: the exit
 * status the job sees and the lines the log holds. So each test spawns the
 * real script against a stand-in binary, through the `FIREBASE_TOOLS_BIN`
 * seam, with the backoff unit set to zero.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/rmSync; Bun has no temp-directory or recursive-remove API
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { run as runChild } from '../.claude/hooks/run.ts';

const SCRIPT = path.join(import.meta.dir, 'firebase-tools.sh');

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'firebase-tools-test-'));
  // A lockfile of this test's own, in the shape of the root bun.lock's
  // entry, so a bump of the real pin does not change these tests.
  fs.writeFileSync(
    path.join(directory, 'bun.lock'),
    '    "firebase-tools": ["firebase-tools@15.30.2", "", { "bin": { "firebase": "lib/bin/firebase.js" } }, "sha512-stand-in"],\n'
  );
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

// The error the CLI catches and prints at debug level only.
const CAUSE =
  'GaxiosError: request to https://sts.googleapis.com/v1/token failed, reason: read ECONNRESET';

// Stand-ins for what a public log must never show. None is a credential.
const LEAKS = [
  'Authorization: Bearer ya29.stand-in-access-token',
  '{"subject_token":"eyJzdGFuZA.eyJpbg.c2ln","access_token":"stand-in-opaque-value"}',
  'client_secret=stand-in-secret-value',
];

/**
 * A stand-in `firebase` binary. It answers `--version`, and for any other
 * command it fails its first `failures` calls and passes after them. It
 * counts its calls in a file, because each attempt is a new process.
 */
function standIn(failures: number, version = '15.30.2'): string {
  const bin = path.join(directory, 'firebase');
  const calls = path.join(directory, 'calls');
  fs.writeFileSync(
    bin,
    [
      '#!/usr/bin/env bash',
      `if [ "$1" = "--version" ]; then echo "${version}"; exit 0; fi`,
      `n=$(( $(cat "${calls}" 2>/dev/null || echo 0) + 1 ))`,
      `echo "$n" > "${calls}"`,
      // As the real CLI does: append debug lines to the log in the working
      // directory, and delete that log before an exit below 2.
      'echo "[debug] Command: firebase $*" >> firebase-debug.log',
      `if [ "$n" -le ${failures} ]; then`,
      String.raw`  echo "{\"status\":\"error\",\"call\":$n,\"id_token\":\"stand-in-opaque-value\"}"`,
      `  echo "[debug] ${CAUSE} (call $n)" >> firebase-debug.log`,
      `  echo '[debug] ${LEAKS.join(' ')}' >> firebase-debug.log`,
      '  echo "Error: Failed to authenticate, have you run firebase login?" >&2',
      '  rm -f firebase-debug.log',
      '  exit 1',
      'fi',
      'rm -f firebase-debug.log',
      String.raw`echo "{\"status\":\"success\",\"call\":$n,\"args\":\"$*\"}"`,
      '',
    ].join('\n'),
    { mode: 0o755 }
  );
  return bin;
}

function run(arguments_: string[], environment: Record<string, string> = {}) {
  const result = runChild(['bash', SCRIPT, ...arguments_], {
    // The CLI writes its debug log in the working directory.
    cwd: directory,
    env: {
      ...process.env,
      FIREBASE_TOOLS_BACKOFF_SECONDS: '0',
      FIREBASE_TOOLS_LOCKFILE: path.join(directory, 'bun.lock'),
      ...environment,
    },
  });
  return {
    status: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

const lines = (text: string): string[] =>
  text.split('\n').filter((line) => line !== '');

describe('retry', () => {
  test('prints the version before the first attempt and passes on attempt 1', () => {
    const result = run(['retry', 'deploy', '--only', 'hosting:site'], {
      FIREBASE_TOOLS_BIN: standIn(0),
    });

    expect(result.status).toBe(0);
    expect(lines(result.stdout)).toEqual([
      'firebase-tools version: 15.30.2 (the root bun.lock pin)',
      'firebase-tools deploy: attempt 1 of 3',
      '{"status":"success","call":1,"args":"deploy --only hosting:site"}',
      'firebase-tools debug log kept for this attempt, line count: 1 (printed only when an attempt fails)',
      'firebase-tools deploy passed on attempt 1 of 3',
    ]);
  });

  test('names each failed attempt and the attempt that passed', () => {
    const result = run(['retry', 'deploy'], { FIREBASE_TOOLS_BIN: standIn(2) });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      '::warning::firebase-tools deploy attempt 1 of 3 failed (exit 1); retrying in 0s'
    );
    expect(result.stdout).toContain(
      '::warning::firebase-tools deploy attempt 2 of 3 failed (exit 1); retrying in 0s'
    );
    expect(result.stdout).toContain(
      'firebase-tools deploy passed on attempt 3 of 3'
    );
    expect(result.stdout).not.toContain('::error::');
  });

  test('a command that fails on every attempt fails the step', () => {
    const result = run(['retry', 'deploy'], {
      FIREBASE_TOOLS_BIN: standIn(99),
    });

    expect(result.status).toBe(1);
    expect(fs.readFileSync(path.join(directory, 'calls'), 'utf8').trim()).toBe(
      '3'
    );
    expect(lines(result.stdout).at(-1)).toBe(
      '::error::firebase-tools deploy failed after 3 attempts'
    );
    expect(result.stdout).toContain(
      '::warning::firebase-tools deploy attempt 3 of 3 failed (exit 1)'
    );
    expect(result.stdout).not.toContain('passed on attempt');
    // The command's own error reaches the log on each attempt.
    expect(lines(result.stderr)).toEqual(
      Array.from(
        { length: 3 },
        () => 'Error: Failed to authenticate, have you run firebase login?'
      )
    );
  });

  test('the backoff is one unit, then two', () => {
    const sleeps = path.join(directory, 'sleeps');
    const fakeBin = path.join(directory, 'bin');
    fs.mkdirSync(fakeBin);
    fs.writeFileSync(
      path.join(fakeBin, 'sleep'),
      `#!/usr/bin/env bash\necho "$1" >> "${sleeps}"\n`,
      { mode: 0o755 }
    );

    const result = run(['retry', 'deploy'], {
      FIREBASE_TOOLS_BIN: standIn(99),
      FIREBASE_TOOLS_BACKOFF_SECONDS: '10',
      PATH: `${fakeBin}:${process.env.PATH}`,
    });

    expect(result.status).toBe(1);
    expect(lines(fs.readFileSync(sleeps, 'utf8'))).toEqual(['10', '20']);
    expect(result.stdout).toContain('retrying in 10s');
    expect(result.stdout).toContain('retrying in 20s');
  });

  test('with a stdout file, the file holds the passing attempt alone', () => {
    const out = path.join(directory, 'deploy-output.json');
    const result = run(['retry', 'hosting:channel:deploy', 'pr-1', '--json'], {
      FIREBASE_TOOLS_BIN: standIn(1),
      FIREBASE_TOOLS_STDOUT_FILE: out,
    });

    expect(result.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(out, 'utf8'))).toEqual({
      status: 'success',
      call: 2,
      args: 'hosting:channel:deploy pr-1 --json',
    });
    // The failed attempt's `--json` error is in the log, not lost in the file.
    expect(result.stdout).toContain(
      "The command's output follows (credentials redacted)."
    );
    expect(result.stdout).toContain(
      '{"status":"error","call":1,"id_token":"[redacted]"}'
    );
    expect(result.stdout).not.toContain('"status":"success"');
  });
});

describe('what a failed attempt shows', () => {
  test('the error the CLI hides, from the debug log the CLI deletes', () => {
    const result = run(['retry', 'deploy'], { FIREBASE_TOOLS_BIN: standIn(1) });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      '::group::firebase-tools debug log of the failed attempt (last 80 lines, credentials redacted)'
    );
    expect(result.stdout).toContain(`[debug] ${CAUSE} (call 1)`);
    // The log of the attempt that passed is not printed.
    expect(result.stdout).not.toContain('(call 2)');
  });

  test('each failed attempt shows its own log, and no earlier one', () => {
    const result = run(['retry', 'deploy'], {
      FIREBASE_TOOLS_BIN: standIn(99),
    });

    for (const call of [1, 2, 3]) {
      expect(result.stdout.split(`${CAUSE} (call ${call})`)).toHaveLength(2);
    }
  });

  test('no credential reaches the log, from the debug log or the stdout file', () => {
    const result = run(['retry', 'deploy', '--json'], {
      FIREBASE_TOOLS_BIN: standIn(99),
      FIREBASE_TOOLS_STDOUT_FILE: path.join(directory, 'deploy-output.json'),
    });

    expect(result.stdout).toContain('"id_token":"[redacted]"');
    expect(result.stdout).toContain('Authorization: Bearer [redacted]');
    expect(result.stdout).toContain('"subject_token":"[redacted]"');
    expect(result.stdout).toContain('"access_token":"[redacted]"');
    expect(result.stdout).toContain('client_secret=[redacted]');
    for (const leak of [
      'ya29.',
      'eyJ',
      'stand-in-opaque-value',
      'stand-in-secret-value',
    ]) {
      expect(result.stdout).not.toContain(leak);
    }
  });

  test('leaves no debug log behind', () => {
    run(['retry', 'deploy'], { FIREBASE_TOOLS_BIN: standIn(1) });

    const left = fs.readdirSync(directory);
    expect(left.toSorted((a, b) => a.localeCompare(b))).toEqual([
      'bun.lock',
      'calls',
      'firebase',
    ]);
  });

  test('says so when the CLI wrote no debug log', () => {
    const bin = path.join(directory, 'silent');
    fs.writeFileSync(
      bin,
      '#!/usr/bin/env bash\n[ "$1" = "--version" ] && echo 15.30.2 && exit 0\nexit 1\n',
      {
        mode: 0o755,
      }
    );

    const result = run(['retry', 'deploy'], { FIREBASE_TOOLS_BIN: bin });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      'firebase-tools left no debug log for this attempt.'
    );
  });
});

describe('once', () => {
  test('makes one attempt and returns the command’s own status and output', () => {
    const result = run(['once', 'hosting:channel:delete', 'pr-1'], {
      FIREBASE_TOOLS_BIN: standIn(99),
    });

    expect(result.status).toBe(1);
    expect(fs.readFileSync(path.join(directory, 'calls'), 'utf8').trim()).toBe(
      '1'
    );
    expect(result.stdout).toBe(
      '{"status":"error","call":1,"id_token":"stand-in-opaque-value"}\n'
    );
    expect(result.stdout).not.toContain('::warning::');
  });
});

describe('version', () => {
  test('prints the version line', () => {
    const result = run(['version'], { FIREBASE_TOOLS_BIN: standIn(0) });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      'firebase-tools version: 15.30.2 (the root bun.lock pin)\n'
    );
  });
});

describe('an install that is not the pin', () => {
  test.each(['version', 'retry'])(
    '%s fails and names both versions',
    (mode) => {
      const result = run([mode, 'deploy'], {
        FIREBASE_TOOLS_BIN: standIn(0, '15.32.1'),
      });

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(
        '::error::firebase-tools 15.32.1 is installed, but the root bun.lock holds firebase-tools@15.30.2.'
      );
      // No attempt was made on the wrong version.
      expect(fs.existsSync(path.join(directory, 'calls'))).toBe(false);
    }
  );

  test('a lockfile with no firebase-tools entry fails', () => {
    fs.writeFileSync(path.join(directory, 'bun.lock'), '{}\n');

    const result = run(['version'], { FIREBASE_TOOLS_BIN: standIn(0) });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      'the root bun.lock holds no firebase-tools'
    );
  });
});

describe('a missing install', () => {
  test.each(['version', 'once', 'retry'])(
    '%s fails and does not download',
    (mode) => {
      const result = run([mode, 'deploy'], {
        FIREBASE_TOOLS_BIN: path.join(
          directory,
          'node_modules',
          '.bin',
          'firebase'
        ),
      });

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(
        '::error::firebase-tools is not installed at'
      );
      expect(result.stdout).toContain('bun install --frozen-lockfile');
    }
  );
});

describe('usage', () => {
  test.each([[[]], [['deploy']], [['retry']], [['once']]])(
    '%j exits 2',
    (arguments_) => {
      const result = run(arguments_, { FIREBASE_TOOLS_BIN: standIn(0) });

      expect(result.status).toBe(2);
      expect(result.stderr).toContain('usage: scripts/firebase-tools.sh');
    }
  );
});

describe('the runtime', () => {
  test('runs a binary whose shebang names node on Bun (ADR-0065)', () => {
    const bin = path.join(directory, 'firebase');
    fs.writeFileSync(
      bin,
      [
        '#!/usr/bin/env node',
        'if (process.argv[2] === "--version") console.log("15.30.2");',
        'else console.log(`bun=${process.versions.bun ?? "none"}`);',
        '',
      ].join('\n'),
      { mode: 0o755 }
    );

    const result = run(['once', 'deploy'], { FIREBASE_TOOLS_BIN: bin });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`bun=${Bun.version}`);
  });
});
