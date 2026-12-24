/**
 * `scripts/schema-drift.sh` and its job (#4105). Only trunk runs them, so no
 * pull request would show that the comparison stopped failing the run, or
 * that it wrote to the real database or put its password in a public log.
 * What counts as a difference is tested in `api/internal/schemadrift`.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs'; // node-import:ignore: mkdtempSync/chmodSync/rmSync; Bun has no equivalents
import os from 'node:os'; // node-import:ignore: os.tmpdir(); Bun has no tmpdir API
import path from 'node:path'; // node-import:ignore: path.join; Bun has no path API
import { run } from '../.claude/hooks/run.ts';
import { classify } from './ci-transient.ts';

const SCRIPT = path.join(import.meta.dir, 'schema-drift.sh');
const PASSWORD = String.raw`pa55@of/the\deployed%one`;

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-drift-test-'));
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

function standIn(name: string, body: string): void {
  const bin = path.join(directory, name);
  fs.writeFileSync(bin, `#!/usr/bin/env bash\n${body}\n`);
  fs.chmodSync(bin, 0o755);
}

// `docker exec` answers a version query from `versions-<port>`, and writes
// down the environment each program was given.
function compare(options: {
  drift?: number;
  goose?: number;
  dump?: number;
  deployed?: string;
}) {
  const calls = path.join(directory, 'calls');
  const proxy = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: { data() {} },
  });
  const port = String(proxy.port);
  fs.writeFileSync(
    path.join(directory, `versions-${port}`),
    options.deployed ?? '1\n2\n'
  );
  fs.writeFileSync(path.join(directory, 'versions-5999'), '1\n2\n');
  standIn('cloud-sql-proxy', 'exit 0');
  standIn(
    'docker',
    `echo "docker $*" >> "${calls}"
case "$1 $*" in
  "run "*) echo the-container ;;
  *" pg_dump "*) echo "options $PGOPTIONS" >> "${calls}"; printf '%s' "$PGPASSWORD" > "${directory}/password"; exit ${options.dump ?? 0} ;;
  *" psql "*) echo "options $PGOPTIONS" >> "${calls}"
    all="$*"; port="\${all#* -p }"; cat "${directory}/versions-\${port%% *}" ;;
esac`
  );
  standIn(
    'go',
    `echo "go $*" >> "${calls}"
case "$*" in
  "tool goose "*) echo "what goose said"; exit ${options.goose ?? 0} ;;
  "build -o "*) printf '%s\n' '#!/usr/bin/env bash' 'echo "what the comparison said"' 'exit ${options.drift ?? 0}' > "$3"; chmod +x "$3" ;;
esac`
  );

  const result = run(['bash', SCRIPT], {
    env: {
      PATH: `${directory}:${process.env.PATH ?? ''}`,
      INSTANCE_CONNECTION_NAME: 'project:region:instance',
      MIGRATE_DSN: `postgres://owner:${encodeURIComponent(PASSWORD)}@_/name?sslmode=disable`,
      POSTGRES_IMAGE: 'postgres:16-alpine',
      PROXY_PORT: port,
      LOCAL_PORT: '5999',
    },
  });
  proxy.stop(true);
  return {
    ...result,
    output: result.stdout + result.stderr,
    calls: fs.readFileSync(calls, 'utf8').trim().split('\n'),
    port,
  };
}

describe('schema-drift.sh', () => {
  test('dumps both databases with the arguments the Go test uses, and passes when they agree', () => {
    const result = compare({});

    expect(result.exitCode).toBe(0);
    const flags = fs
      .readFileSync(
        path.join(import.meta.dir, '../api/internal/schemadrift/pg_dump.args'),
        'utf8'
      )
      .trim()
      .replaceAll('\n', ' ');
    const dumps = result.calls.filter((call) => call.includes(' pg_dump '));
    expect(dumps).toEqual(
      [result.port, '5999'].map(
        (port) =>
          `docker exec -e PGPASSWORD -e PGOPTIONS the-container pg_dump -h 127.0.0.1 -p ${port} -U owner -d name ${flags}`
      )
    );
  });

  test('migrates the throwaway database only, and opens the deployed one read-only', () => {
    const result = compare({ drift: 1 });

    const goose = result.calls.filter((call) =>
      call.includes('goose postgres')
    );
    expect(goose).toHaveLength(1);
    expect(goose[0]).toContain('postgres://owner@127.0.0.1:5999/name');
    const options = result.calls.filter((call) => call.startsWith('options '));
    expect(options).toHaveLength(4);
    expect(new Set(options)).toEqual(
      new Set(['options -c default_transaction_read_only=on'])
    );
  });

  test('fails when the schemas differ, and removes its container', () => {
    const result = compare({ drift: 1 });

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('what the comparison said');
    expect(result.output).toContain('::error::The deployed schema differs');
    expect(result.output).not.toContain('this commit does not hold');
    expect(result.calls.at(-1)).toBe('docker rm -f the-container');
  });

  test('names the migrations a later run applied', () => {
    const result = compare({ drift: 1, deployed: '1\n2\n3\n4\n' });

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('this commit does not hold: 3 4.');
  });

  test('fails when it cannot read a schema or build one', () => {
    expect(compare({ dump: 1 }).exitCode).not.toBe(0);
    const unread = compare({ drift: 2 });
    expect(unread.exitCode).toBe(2);
    expect(unread.output).not.toContain('schema differs');
    const unbuilt = compare({ goose: 1 });
    expect(unbuilt.exitCode).toBe(1);
    expect(unbuilt.stderr).toContain('what goose said');
  });

  test('decodes the password, and puts it in no argument and no output', () => {
    const result = compare({ drift: 1, deployed: '3\n' });

    expect(fs.readFileSync(path.join(directory, 'password'), 'utf8')).toBe(
      PASSWORD
    );
    for (const form of [PASSWORD, encodeURIComponent(PASSWORD)]) {
      expect(result.output).not.toContain(form);
      expect(result.calls.join('\n')).not.toContain(form);
    }
  });
});

describe('the schema-drift job', () => {
  type Job = {
    needs?: string | string[];
    if?: string;
    steps?: { name?: string; run?: string }[];
  };
  const { jobs } = Bun.YAML.parse(
    fs.readFileSync(
      path.join(import.meta.dir, '../.github/workflows/ci.yml'),
      'utf8'
    )
  ) as { jobs: Record<string, Job> };
  const step = jobs['schema-drift']?.steps?.find((s) =>
    s.run?.includes('scripts/schema-drift.sh')
  );

  test('runs after a migrate that passed, and holds back no other job', () => {
    expect(jobs['schema-drift']?.needs).toBe('migrate');
    expect(jobs['schema-drift']?.if).toContain(
      "needs.migrate.result == 'success'"
    );
    const waiting = Object.entries(jobs).filter(([, job]) =>
      [job.needs ?? []].flat().includes('schema-drift')
    );
    expect(waiting).toEqual([]);
  });

  test('a difference is never taken for a failed download', () => {
    const verdict = classify([
      {
        id: 1,
        name: 'schema-drift',
        conclusion: 'failure',
        steps: [{ name: step?.name ?? '', conclusion: 'failure' }],
        log: 'HTTP 503\n##[error]Process completed with exit code 1.',
      },
    ]);
    expect(verdict.transient).toBe(false);
    expect(verdict.reason).toContain('not a setup or download step');
  });
});
