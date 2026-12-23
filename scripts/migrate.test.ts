/**
 * `scripts/migrate.sh` -- the production migration step. Only trunk's
 * `migrate` job runs it, so no pull request would show that it stopped
 * accepting a migration that arrives out of version order (#3946).
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/chmodSync/rmSync; Bun has no equivalents
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { run } from '../.claude/hooks/run.ts';

const SCRIPT = path.join(import.meta.dir, 'migrate.sh');

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'migrate-test-'));
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

function standIn(name: string, body: string): void {
  const bin = path.join(directory, name);
  fs.writeFileSync(bin, `#!/usr/bin/env bash\n${body}\n`);
  fs.chmodSync(bin, 0o755);
}

test('applies a migration whose version is lower than one already applied', () => {
  const calls = path.join(directory, 'calls');
  standIn('cloud-sql-proxy', 'exit 0');
  standIn('go', `echo "$*" >> "${calls}"`);
  const proxy = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: { data() {} },
  });

  const result = run(['bash', SCRIPT], {
    env: {
      PATH: `${directory}:${process.env.PATH ?? ''}`,
      INSTANCE_CONNECTION_NAME: 'project:region:instance',
      DB_USER: 'user',
      DB_PASS: 'pass',
      DB_NAME: 'name',
      PROXY_PORT: String(proxy.port),
    },
  });
  proxy.stop(true);

  expect(result.stderr).toBe('');
  expect(result.exitCode).toBe(0);
  expect(fs.readFileSync(calls, 'utf8')).toMatch(
    /^tool goose postgres \S+ -dir=db\/migrations -allow-missing up\n$/
  );
});
