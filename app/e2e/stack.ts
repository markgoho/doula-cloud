import { parseJson, readJson } from '#lib/readJson.js';
import { defined } from '../src/testing/defined';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, constants, loadavg } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext } from '@playwright/test';
// outboxMail.ts imports MAILBOX_URL and WORKER_SECRET back from this
// file, so this is a deliberate cycle -- safe because both sides only
// reach for the other's export inside a function body, never at module
// scope, so neither is read before the whole graph has finished loading.
import { readMailbox } from './outboxMail';
import { requireClockProject } from './clockProject';
import { isRepeatingIds, randomUUID } from './repeatableIds';
import {
	E2E_API_HOST,
	E2E_API_PORT,
	E2E_EMULATOR_HOST,
	E2E_EMULATOR_PORT,
	DB_HOST,
	DB_PORT,
	GCS_HOST,
	GCS_PORT,
	MAILBOX_HOST,
	MAILBOX_PORT,
	E2E_OPS_HOST,
	E2E_OPS_PORT,
	OPS_DEV_SERVER_ORIGIN,
	OPS_PREVIEW_SERVER_ORIGIN,
	PORT_OFFSET,
	PORT_OFFSET_ROOT,
	E2E_COMPOSE_FILE,
	E2E_HEARTBEAT_INTERVAL_MS,
	e2eApiBinaryPath,
	e2eDatabaseToolsPath,
	e2eOpsBinaryPath,
	e2eComposeProject,
	e2eHeartbeatPath,
	e2ePidfilePath
} from './ports';
import {
	doesPortAnswer,
	endGroup,
	mustRun,
	runCommand,
	runStep,
	seconds,
	stackLimits,
	StackStepError,
	untilReady,
	type StepLimits,
	type StepWatch
} from './stackStep';

// Absolute, so ops/'s Playwright run, whose working directory is ops/,
// brings up the same stack app/'s does.
const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_DIR = path.resolve(APP_DIR, '..', 'api');

// The fake-gcs-server in compose.e2e.yaml, and the one bucket the BFF is
// pointed at. Both halves matter to the Go storage SDK: it reads
// STORAGE_EMULATOR_HOST as a bare host:port (see the SDK's own doc.go
// example) and builds an http endpoint from it, and it will not create a
// missing bucket on first write -- seedGCSBucket below does that.
const GCS_BUCKET = 'doula-cloud-e2e-attachments';
// Every compose invocation below is scoped to this project name so two
// worktrees' stacks don't collide on container names -- compose defaults
// the project name to the compose dir's basename ("app" everywhere), which
// would otherwise be shared. The name is built in e2e/ports.ts, beside the
// PORT_OFFSET it is derived from, because `.claude/hooks/e2e-stack-reap.ts`
// has to recognize these names to find the stack a killed session left
// running and would go silently inert if the two ever drifted.
const COMPOSE_PROJECT = e2eComposeProject(PORT_OFFSET);
const COMPOSE_ARGS = ['compose', '-p', COMPOSE_PROJECT, '-f', path.join(APP_DIR, E2E_COMPOSE_FILE)];
// compose.e2e.yaml reads these for its host port bindings and the gcs
// service's -external-url; unset (offset 0) falls back to the compose
// file's own defaults, so CI and the main checkout are unaffected.
const COMPOSE_ENV = {
	...process.env,
	...(PORT_OFFSET && { DB_HOST_PORT: String(DB_PORT), GCS_HOST_PORT: String(GCS_PORT) })
};
// firebase.json has no CLI flag for the auth emulator's port -- only
// --config <path>. At offset 0 (main checkout, CI) startEmulator passes no
// --config at all, so firebase-tools resolves the committed firebase.json
// exactly as it does today. A real worktree gets its own copy, port
// rewritten, written next to it and gitignored (see .gitignore).
// import.meta.dir is Bun-only; Playwright's own CLI (node_modules/.bin/playwright)
// runs under Node, and it's the one that loads this file transitively via
// global-setup.ts -- import.meta.url -> fileURLToPath is the portable way
// to get this file's own directory under both runtimes.
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIREBASE_CONFIG_PATH = path.join(REPO_ROOT, 'firebase.json');
const WORKTREE_FIREBASE_CONFIG_PATH = path.join(REPO_ROOT, '.firebase.e2e.json');

function emulatorConfigPath(): string | undefined {
	if (!PORT_OFFSET) return undefined;
	const config = parseJson<{ emulators: { auth: { port: number } } }>(readFileSync(FIREBASE_CONFIG_PATH, 'utf8'));
	config.emulators.auth.port = E2E_EMULATOR_PORT;
	writeFileSync(WORKTREE_FIREBASE_CONFIG_PATH, JSON.stringify(config, undefined, 2));
	return WORKTREE_FIREBASE_CONFIG_PATH;
}
const LIMITS = stackLimits(process.env.CI !== undefined);
// How long one request of a seed may take.
export const REQUEST_LIMIT_MS = LIMITS.callMs;

// `docker compose` and `podman compose` share the same v2 CLI syntax, so
// this doubles as the binary to exec for the db-only compose stack
// (compose.e2e.yaml) and for the `compose exec` calls below that run SQL
// against it. Local dev defaults to Podman (see docs/testing/e2e.md); CI sets
// CONTAINER_ENGINE=docker, since GH-hosted runners ship Docker natively
// with no rootless-socket setup and no docker-compose-as-external
// -provider translation layer required.
const CONTAINER_ENGINE = process.env.CONTAINER_ENGINE ?? 'podman';
const COMPOSE = [CONTAINER_ENGINE, ...COMPOSE_ARGS] as const;

function startHelp(): string {
	const { npm_package_name: packageName, npm_lifecycle_event: script } = process.env;
	const again = packageName && script ? `bun run --cwd ${packageName} ${script}` : 'the same command';
	return [
		`This machine's load average is ${defined(loadavg()[0]).toFixed(0)} on ${availableParallelism()} CPUs.`,
		`See what is running: ${CONTAINER_ENGINE} ps -a`,
		`Then try again: ${again}`
	].join('\n');
}

function stopHelp(): string {
	return [
		`See what is left: ${CONTAINER_ENGINE} ps -a --filter label=com.docker.compose.project=${COMPOSE_PROJECT}`,
		`Then take it down: ${COMPOSE.join(' ')} down -v`
	].join('\n');
}

type StackStep = <T>(name: string, work: (watch: StepWatch) => Promise<T>, limits?: Partial<StepLimits>) => Promise<T>;

// Steps that share one ceiling, counted from now.
function stepsWithin(ceilingMs: number, help: () => string, interrupt?: AbortSignal): StackStep {
	const since = performance.now();
	return (name, work, limits) =>
		runStep(name, { stallMs: LIMITS.stallMs, ceilingMs, since, interrupt, ...limits }, help, work);
}

// One step on its own, for what runs once the stack is up.
export const stackStep: StackStep = (name, work, limits) => stepsWithin(LIMITS.startMs, startHelp)(name, work, limits);

// The Firebase Auth emulator (see firebase.json) and the Go BFF (see
// startAPI below) are both plain host processes now -- Postgres is the
// only piece still worth containerizing (see compose.e2e.yaml). Shared
// pidfile pattern for both, so `bun run dev:full` (scripts/dev-full.ts)
// gets the same clean-teardown behavior as the Playwright e2e run
// (global-setup.ts/global-teardown.ts).
const EMULATOR_PIDFILE = e2ePidfilePath('firebase-emulator', PORT_OFFSET);
const API_PIDFILE = e2ePidfilePath('api', PORT_OFFSET);
const API_BINARY_PATH = e2eApiBinaryPath(PORT_OFFSET);
const DATABASE_TOOLS_PATH = e2eDatabaseToolsPath(PORT_OFFSET);
const OPS_PIDFILE = e2ePidfilePath('ops', PORT_OFFSET);
const OPS_BINARY_PATH = e2eOpsBinaryPath(PORT_OFFSET);
const MAILBOX_PIDFILE = e2ePidfilePath('mailbox', PORT_OFFSET);
const MAILBOX_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mailbox.ts');

// Where the liveness heartbeat lives (#1193, e2e/ports.ts). `undefined`
// for the main checkout and CI, which have no worktree root to write
// beside -- and no need to, since e2e-stack-reap.ts never reaps the
// unsuffixed `doula-cloud-e2e` project their `.port-offset`-less stack
// runs under.
const HEARTBEAT_PATH = PORT_OFFSET_ROOT ? e2eHeartbeatPath(PORT_OFFSET_ROOT) : undefined;
let heartbeatTimer: ReturnType<typeof setInterval> | undefined;

// Touches the heartbeat file's mtime forward. Best-effort: a write that
// fails here just loses this one signal; it may never throw out of a stack bring-up or teardown.
function touchHeartbeat(): void {
	if (!HEARTBEAT_PATH) return;
	try {
		writeFileSync(HEARTBEAT_PATH, String(Date.now()));
	} catch {
		// best effort -- see above
	}
}

// Started with the stack's first step, so a start slowed by a busy machine
// is not taken for an orphan, and stopped by a start that fails. `global-setup.ts` and
// `development-full.ts` are both long-lived processes for the whole
// run -- Playwright's own runner process executes globalSetup and
// globalTeardown itself and stays up for every worker in between, and
// `dev:full` is the interactive process a person leaves running -- so
// the same module instance that starts this timer is still resident to
// stop it. No `*.e2e.ts` spec calls startStack/stopStack itself (see
// simulation-harness.e2e.ts's own comment on why not), so there is
// never a second, short-lived module instance racing this one.
// `.unref()`'d so the timer itself can never be the reason a process
// stays alive past its own work.
function startHeartbeat(): void {
	if (!HEARTBEAT_PATH) return;
	touchHeartbeat();
	// eslint-disable-next-line unicorn-js/no-top-level-assignment-in-function -- module-level handle so stopHeartbeat can clear the same timer startHeartbeat armed
	heartbeatTimer = setInterval(touchHeartbeat, E2E_HEARTBEAT_INTERVAL_MS);
	heartbeatTimer.unref();
}

// Stops the timer and removes the file, rather than just letting it go
// stale: a clean stopStack has nothing left to claim liveness for, and a
// stale-but-present file is a needless thing for anyone reading it by
// hand to puzzle over. Either way -- timer cleared or file removed --
// the signal simply stops being written, which is what lets an
// orphaned stack still age into reapability the normal way (#1193).
function stopHeartbeat(): void {
	if (heartbeatTimer) {
		clearInterval(heartbeatTimer);
		// eslint-disable-next-line unicorn-js/no-top-level-assignment-in-function -- see startHeartbeat's own disable comment
		heartbeatTimer = undefined;
	}
	if (HEARTBEAT_PATH) rmSync(HEARTBEAT_PATH, { force: true });
}

// The sandbox mail settings (#764). These are set explicitly rather than
// inherited, and that is the point: `app/.env.local` carries a real
// Mailgun key and the account's sandbox domain for interactive dev, bun
// loads it before this file runs, and without these four lines a local
// e2e run or a simulation run would post real mail to real Mailgun.
// MAILGUN_API_BASE redirects every one of the eleven mail kinds to
// e2e/mailbox.ts instead; MAILGUN_DOMAIN is what the From/Reply-To
// identities in api/main.go are built from, so it is the domain every
// persona's address sits under.
const MAILGUN_SIM_DOMAIN = 'sim.doula.cloud';
const MAILGUN_WEBHOOK_SIGNING_KEY = 'e2e-mailgun-signing-key';
// The shared secret every `process-*` outbox endpoint checks
// (X-Internal-Secret, api/internal/outbox/handler.go). Empty refuses
// every call, so a stack that never set it could not drain an outbox at
// all -- which is how mail stayed unobservable here until now.
const NOTIFICATION_WORKER_SECRET = 'e2e-worker-secret';

// The signing secret the BFF verifies the fake clearinghouse's webhooks
// with; clearinghouse.ts signs with it.
export const CLEARINGHOUSE_WEBHOOK_SECRET = 'whsec_ZTJlLWNsZWFyaW5naG91c2Utc2VjcmV0';

// The signing secret the BFF verifies Stripe's account events with, and
// stripeAccount.ts signs with. A developer's own, for `stripe listen`, wins.
export const ACCOUNT_WEBHOOK_SECRET = process.env.STRIPE_ACCOUNT_WEBHOOK_SECRET || 'whsec_e2e_account';

export const MAILBOX_URL =`http://${MAILBOX_HOST}:${MAILBOX_PORT}`;
export const MAILBOX_DOMAIN = MAILGUN_SIM_DOMAIN;
export const WORKER_SECRET = NOTIFICATION_WORKER_SECRET;

// The two SessionStart reapers, run once more just before a stack comes
// up (#1687). A long-lived session starts seldom, so orphans a killed
// session left -- Go test containers, other worktrees' e2e stacks and
// their host processes -- could sit on the shared Podman machine for
// days, and this is the moment the space matters: `compose up` under a
// starved machine is what timed out in #889. Each reaper keeps whatever
// a live owner still holds, fails open and exits 0, so a failure here
// only ever costs the cleanup, never the stack. Skipped in CI, whose
// runner holds no other session's leftovers. Each takes a few seconds on
// a healthy machine; the timeout caps what a hung Podman machine can cost
// a start, and a reaper cut off there is finished by the next run.
const REAPER_HOOKS = ['testdb-reap.ts', 'e2e-stack-reap.ts'];
const REAPER_LIMIT_MS = 20_000;

async function reapOrphans(step: StackStep) {
	if (process.env.CI) return;
	for (const hook of REAPER_HOOKS) {
		try {
			await step(
				'looking for stacks that ended sessions left',
				(watch) => mustRun(watch, ['bun', path.join(REPO_ROOT, '.claude', 'hooks', hook)], { isEchoed: true }),
				{ ceilingMs: REAPER_LIMIT_MS, since: performance.now() }
			);
		} catch {
			// bun missing, the limit -- the stack still comes up.
		}
	}
}

// Brings up the whole e2e stack: the Firebase Auth emulator, the db-only
// compose stack (see compose.e2e.yaml), the goose migrations and the
// app_e2e login role against it, and finally the Go BFF -- all but
// Postgres running as host processes reaching each other over loopback.
// Sequenced by hand (db, then migrate, then the role, then the BFF)
// because that used to be compose's own `depends_on` chain; each step
// still needs the one before it to have actually finished.
//
// appOrigin is the front-end origin this run's caller will actually make
// requests from -- DEV_SERVER_ORIGIN for `bun run dev:full`,
// PREVIEW_SERVER_ORIGIN for the Playwright stack (see ports.ts) -- so the
// BFF's csrf.Wrap (api/internal/csrf) is configured for the one origin
// that's really going to call it, not a hardcoded union of both.
//
// A start that fails, or that Ctrl-C ends, takes down what it started
// (#4126). It listens for the signals itself because the host processes and
// the commands it runs lead process groups of their own, which a terminal's
// Ctrl-C does not reach.
export async function startStack(appOrigin: string): Promise<void> {
	// eslint-disable-next-line unicorn-js/no-top-level-assignment-in-function -- stopStack waits for a start still under way
	starting = bringUp(appOrigin);
	await starting;
}

let starting: Promise<void> = Promise.resolve();
export const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

async function bringUp(appOrigin: string): Promise<void> {
	const interrupt = new AbortController();
	const onSignal = (signal: NodeJS.Signals) => {
		interrupt.abort(new StackStepError(`stack: ${signal} stopped the start.`, 128 + constants.signals[signal]));
	};
	for (const signal of STOP_SIGNALS) process.on(signal, onSignal);
	const step = stepsWithin(LIMITS.startMs, startHelp, interrupt.signal);
	startHeartbeat();
	try {
		await reapOrphans(step);
		await step('starting the Auth emulator', startEmulator);
		const seededOperatorUid = await step('adding the operator login', seedOperatorTenant);
		await startDatabase(step);
		await prepareDatabase(step, seededOperatorUid);
		await step('creating the attachments bucket', seedGCSBucket);
		await step('starting the mailbox', startMailbox);
		await step('building the API', (watch) => goBuild(watch, API_BINARY_PATH, '.'));
		await step('starting the API', (watch) => startAPI(watch, appOrigin, {}));
		await step('building doula-ops', (watch) => goBuild(watch, OPS_BINARY_PATH, './cmd/ops'));
		await step('starting doula-ops', startOps);
	} catch (error) {
		console.error('stack: the start did not finish. Taking down what it started.');
		try {
			await tearDown({ quiet: true });
		} catch (teardownError) {
			console.error(teardownError);
		}
		throw error;
	} finally {
		for (const signal of STOP_SIGNALS) process.off(signal, onSignal);
	}
}

// What dev:full and seed:check start from: nothing an earlier run left, and
// a message rather than a stack trace when a limit ends it.
export async function startCleanStack(appOrigin: string): Promise<void> {
	try {
		await stopStack({ quiet: true });
		await startStack(appOrigin);
	} catch (error) {
		if (!(error instanceof StackStepError)) throw error;
		console.error(error.message);
		// eslint-disable-next-line unicorn/no-process-exit -- only the two scripts call this, and the message is the whole report
		process.exit(error.exitCode);
	}
}

function goBuild(watch: StepWatch, output: string, ...packages: string[]) {
	// -v names each package as it compiles, which is how a cold build shows it is moving.
	return mustRun(watch, ['go', 'build', '-v', '-o', output, ...packages], { cwd: API_DIR });
}

interface HostProcess {
	pidfile: string;
	command: readonly [string, ...string[]];
	host: string;
	port: number;
	cwd?: string;
	env?: NodeJS.ProcessEnv;
	// Where its output goes. Unset, it shares this process's.
	logPath?: string;
}

// Runs one of the stack's host processes and waits for its port, in place
// of whatever its pidfile still names.
async function startHostProcess(watch: StepWatch, { pidfile, command, host, port, cwd, env, logPath }: HostProcess) {
	await stopProcess(watch, pidfile);
	const log = logPath === undefined ? undefined : openSync(logPath, 'w');
	const [file, ...arguments_] = command;
	const child = spawn(file, arguments_, {
		stdio: log === undefined ? 'inherit' : ['ignore', log, log],
		detached: true,
		cwd,
		env
	});
	if (log !== undefined) closeSync(log);
	child.unref();
	if (child.pid !== undefined) writeFileSync(pidfile, String(child.pid));

	const readLog = () => (logPath === undefined ? '' : readFileSync(logPath, 'utf8').trim());
	const exited = new Promise<string>((resolve) => {
		child.once('error', (error) => { resolve(error.message); });
		child.once('exit', (code, signal) => {
			resolve(`it exited (${signal ?? `code ${code}`}) before ${host}:${port} answered.\n${readLog()}`.trim());
		});
	});
	await untilReady(watch, () => {
		watch.seen(readLog());
		return doesPortAnswer(host, port);
	}, exited);
}

// The sandbox mailbox (e2e/mailbox.ts), started before the BFF for the
// same reason the database is: the BFF is pointed at it at boot. A plain
// Bun host process, tracked by pidfile exactly like the emulator.
function startMailbox(watch: StepWatch) {
	return startHostProcess(watch, {
		pidfile: MAILBOX_PIDFILE,
		command: ['bun', MAILBOX_SCRIPT],
		host: MAILBOX_HOST,
		port: MAILBOX_PORT,
		env: { ...process.env, MAILGUN_WEBHOOK_SIGNING_KEY }
	});
}

// Deliberately doesn't use `up --wait` for `db`: under CI's rootless
// Podman (when CONTAINER_ENGINE=podman) with docker-compose-as-provider,
// the container starts fine but its healthcheck never reports "healthy",
// so --wait blocks forever (confirmed on trunk -- see git log for this
// file). Asking Postgres itself sidesteps that.
async function startDatabase(step: StackStep) {
	await step('starting the database containers', (watch) =>
		mustRun(watch, [...COMPOSE, 'up', '-d'], { env: COMPOSE_ENV, isEchoed: true })
	);
	await step('waiting for Postgres to accept connections', (watch) =>
		untilReady(watch, async () => (await isPostgresAnswering(watch)) && doesPortAnswer(DB_HOST, DB_PORT))
	);
}

// Over TCP, because the image first runs a server on the Unix socket alone
// while it sets the database up. The published port is no guide either: it
// answers before Postgres does. The size of the data directory is what
// shows a slow first set-up is still moving.
const POSTGRES_PROBE = 'pg_isready -h 127.0.0.1 -U app || { du -s "$PGDATA"; exit 1; }';

async function isPostgresAnswering(watch: StepWatch): Promise<boolean> {
	const { code, output } = await runCommand(
		{ ...watch, seen: () => {} },
		[...COMPOSE, 'exec', '-T', 'db', 'sh', '-c', POSTGRES_PROBE],
		{ env: COMPOSE_ENV }
	);
	watch.seen(output);
	return code === 0;
}

// Creates the one bucket the BFF writes to, the same way prepareDatabase
// creates the one role it logs in as -- a compose service comes up empty,
// and neither the SDK nor the BFF creates its own container. Idempotent
// by way of fake-gcs-server answering 409 for a bucket that already
// exists, which a re-run against a still-warm stack will hit.
async function seedGCSBucket(watch: StepWatch) {
	await untilReady(watch, async () => {
		let response: Response;
		try {
			response = await fetch(`http://${GCS_HOST}:${GCS_PORT}/storage/v1/b?project=doula-cloud`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: GCS_BUCKET }),
				signal: watch.signal
			});
		} catch (error) {
			watch.seen(String(error));
			return false;
		}
		if (response.ok || response.status === 409) return true;
		throw new Error(`couldn't create the ${GCS_BUCKET} bucket: ${response.status} ${await response.text()}`);
	});
}

// Everything the database needs before the BFF can use it, in the order it
// has to happen. Both commands are built first, so a cold build is a step
// of its own. startDatabase has already waited for Postgres.
//
// Simulated time (#762, #778) goes in as the `app` superuser, before a
// single migration runs -- DEFAULT now() binds to a function at CREATE
// TABLE time, so installed any later, every existing default would stay on
// real time. Idempotent: a resumed run against a kept volume calls this
// again and it's a no-op. The grants point each login's search_path at the
// sim schema and give it the USAGE and SELECT sim.now() needs, so they come
// after the logins are made.
async function prepareDatabase(step: StackStep, seededOperatorUid: string) {
	const options = {
		cwd: API_DIR,
		env: { ...process.env, DATABASE_URL: `postgres://app:app@${DB_HOST}:${DB_PORT}/app?sslmode=disable` },
		isEchoed: true
	};
	const simclock = path.join(DATABASE_TOOLS_PATH, 'simclock');
	await step('building the migrate and simclock commands', (watch) =>
		goBuild(watch, `${DATABASE_TOOLS_PATH}/`, './cmd/migrate', './cmd/simclock')
	);
	await step('installing simulated time', (watch) => mustRun(watch, [simclock, 'install', 'app'], options));
	if (isRepeatingIds()) {
		await step('making the ids repeatable', (watch) => mustRun(watch, [simclock, 'repeat-ids'], options));
	}
	await step('applying the migrations', (watch) =>
		mustRun(watch, [path.join(DATABASE_TOOLS_PATH, 'migrate')], options)
	);
	const firstRows = [
		APP_E2E_ROLE_SQL,
		OPS_E2E_ROLE_SQL,
		operatorRowSQL(seededOperatorUid, SEEDED_OPERATOR.name, SEEDED_OPERATOR.email),
		OPEN_SIGNUP_GATE_SQL,
		FLAGS_ON_SQL
	].join(';\n');
	await step('adding the database logins and first rows', (watch) =>
		mustRun(watch, [...COMPOSE, ...PSQL, '-c', firstRows], { env: COMPOSE_ENV })
	);
	for (const role of ['app_e2e', 'ops_e2e']) {
		await step(`granting simulated time to ${role}`, (watch) => mustRun(watch, [simclock, 'grant', role], options));
	}
}

// Runs one SQL statement against the compose `db` via `compose exec` +
// psql, rather than adding a new Postgres client dependency to app/ for
// the handful of one-shot statements the e2e stack needs (provisioning
// app_e2e below, and seedClientPortalUser's insert).
//
// Values are inlined into the -c string (escaped, not passed via psql's
// own -v/:'var' substitution): podman-compose's `exec` passthrough
// doesn't forward -v flags to the exec'd process intact (confirmed
// empirically -- the SQL psql received still had the literal `:'uid'`
// text in it, unsubstituted), so :'var' interpolation never fires. Every
// caller of sqlLiteral in this file controls its own input (this test
// run's prior API/emulator calls, or a hardcoded role name), not
// external input.
const PSQL = ['exec', '-T', 'db', 'psql', '-U', 'app', '-d', 'app', '-v', 'ON_ERROR_STOP=1'] as const;

function execSQL(sql: string) {
	psqlSync(['-c', stampOfNextWrite() + sql], 'inherit');
}

/**
 * SQL that moves the stack's clock, the database's and the BFF's, to one
 * instant. Unlike a jump, it can go back.
 */
export function clockAtSQL(instant: Date): string {
	return `UPDATE sim.offset_row SET delta = timestamptz '${instant.toISOString()}' - pg_catalog.now();`;
}

let stampOfNextWrite: () => string = () => '';

/**
 * Has every statement this file writes happen at the instant `next` gives,
 * so a seed run twice gives its rows the same times. Undefined stops it.
 */
export function stampWrites(next: (() => Date) | undefined): void {
	// eslint-disable-next-line unicorn-js/no-top-level-assignment-in-function -- the one clock every statement here shares
	stampOfNextWrite = next === undefined ? () => '' : () => clockAtSQL(next());
}

function psqlSync(arguments_: readonly string[], stdio: 'inherit' | 'pipe'): string {
	try {
		const output = execFileSync(CONTAINER_ENGINE, [...COMPOSE_ARGS, ...PSQL, ...arguments_], {
			stdio,
			timeout: LIMITS.callMs,
			env: COMPOSE_ENV,
			encoding: 'utf8'
		}) as string | null;
		return output ?? '';
	} catch (error) {
		if (!(error instanceof Error && 'code' in error && error.code === 'ETIMEDOUT')) throw error;
		throw new StackStepError(
			`stack: gave up on a database statement after ${seconds(LIMITS.callMs)}, which is the limit.\n${startHelp()}`
		);
	}
}

function sqlLiteral(value: string): string {
	return `'${value.replaceAll('\'', "''")}'`;
}

// Creates the low-privilege LOGIN role the RLS policies in db/migrations
// apply to. Migration 00002 creates the app_runtime *group* role, but
// nothing can sign in as it until a member role exists -- a real deploy
// would provision that via Cloud SQL IAM instead of a hardcoded
// password.
const APP_E2E_ROLE_SQL =
	"DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_e2e') THEN " +
	"CREATE ROLE app_e2e LOGIN PASSWORD 'app_e2e' IN ROLE app_runtime; END IF; END $$";

// doula-ops's login (ADR-0062), made the same way: 00143 creates the
// ops_runtime group role, and this is the member doula-ops signs in as.
const OPS_E2E_ROLE_SQL =
	"DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ops_e2e') THEN " +
	"CREATE ROLE ops_e2e LOGIN PASSWORD 'ops_e2e' IN ROLE ops_runtime; END IF; END $$";

// Opens #1790's signup gate, which migration 00125 seeds closed. Closed is
// right for the deployed database, where only an address the founder
// added may create a Practice before January; here every spec signs up
// a Practice with an address of its own, and the gate would refuse them
// all. `WHERE opened_at IS NULL` keeps the first record on a long-lived
// `dev:full` stack, the same rule ops's opening follows. It is opened
// with no act on record, as a gate opened before ops had the act was.
const OPEN_SIGNUP_GATE_SQL = 'UPDATE signup_gate SET opened_at = now() WHERE opened_at IS NULL';

// Each Flag is off until the founder turns it on for a Practice (docs/flags.md).
// Here Medicaid billing (#4608), AI assistants (#4636) and the Q&A (#4568) are
// on for every Practice, so the specs, the demo Practice and local work on them all run
// without a turn in ops.
const FLAGS_ON_SQL =
	"INSERT INTO flags (flag_key, on_for_everyone) VALUES ('medicaid-billing', true), ('assistants', true), ('qa', true) ON CONFLICT (flag_key) DO NOTHING";

export function openSignupGate() {
	execSQL(OPEN_SIGNUP_GATE_SQL);
}

/**
 * Publishes a version the way ops does (#2486): an operator's act, then
 * ops_publish_legal_version, which queues a material version's email to
 * each Owner. ops is the one way in, and it takes an operator signed in
 * with a fresh code, so a spec about what follows a publication writes
 * the act as the superuser instead.
 */
export function publishLegalVersion(document: string, version: string, isMaterial: boolean, operatorName: string): void {
	execSQL(
		`DO $$
		 DECLARE
		     v_operator uuid;
		     v_act uuid;
		 BEGIN
		     INSERT INTO operators (identity_uid, name, email)
		     VALUES ('seed-operator-' || gen_random_uuid(), ${sqlLiteral(operatorName)}, 'seed-operator@doula-cloud.invalid')
		     RETURNING id INTO v_operator;
		     INSERT INTO operator_acts (operator_id, action, details)
		     VALUES (v_operator, 'legal_version_published',
		             jsonb_build_object('document', ${sqlLiteral(document)}, 'version', ${sqlLiteral(version)}, 'material', ${isMaterial}, 'requestKey', 'seed'))
		     RETURNING id INTO v_act;
		     IF ops_publish_legal_version(v_act, ${sqlLiteral(document)}, ${sqlLiteral(version)}::date, ${isMaterial}, now()) IS NULL THEN
		         RAISE EXCEPTION 'version % of % was already published', ${sqlLiteral(version)}, ${sqlLiteral(document)};
		     END IF;
		 END
		 $$`
	);
}

// How many emails a publication queued.
export function countLegalNotices(document: string, version: string): number {
	return Number(
		querySQLValue(
			`SELECT count(*) FROM legal_notice_outbox WHERE document = ${sqlLiteral(document)} AND version = ${sqlLiteral(version)}`
		)
	);
}

// Takes a publication back, with the emails it queued, for ops's walk
// of publishing OPS_LEGAL_VERSION (#2486), which doula-api cannot send.
export function unpublishLegalVersion(document: string, version: string): void {
	const where = `document = ${sqlLiteral(document)} AND version = ${sqlLiteral(version)}`;
	execSQL(`DELETE FROM legal_notice_outbox WHERE ${where}; DELETE FROM legal_version_publications WHERE ${where}`);
}

// Closes the gate again, for ops's walk of opening it (#2485).
/**
 * Seeds the webhook arrivals the System section reads (#1996): a verified
 * payment_intent.succeeded on the Connect route an hour ago, and a refused request on
 * the platform route.
 */
export function seedWebhookArrivals() {
	execSQL(
		`INSERT INTO webhook_arrivals (route, outcome, event_id, event_type, arrived_at) VALUES
		 ('stripe_connect', 'accepted', 'evt_e2e_system_paid', 'payment_intent.succeeded', sim.now() - interval '1 hour'),
		 ('stripe_platform', 'signature_refused', NULL, NULL, sim.now() - interval '2 hours')`
	);
}

export function resetFlags() {
	execSQL('TRUNCATE flags, flag_practices, flag_segments');
}

export function closeSignupGate() {
	execSQL('UPDATE signup_gate SET operator_act_id = NULL, opened_at = NULL');
}

// Links a fresh Portal Account to clientID via client_portal_users, with
// signInAddress as its sign-in address -- the address a spec's own
// signInPortalClient (portalClient.ts) requests a magic link for. Nothing
// in the BFF creates this row (see #53: v1 has no Client-portal-
// provisioning endpoint, staff-side or otherwise -- Staff creates a
// Client + Engagement per #52, but linking a Client to portal login
// credentials isn't spec'd anywhere yet), so the e2e test that proves
// login->landing works has to seed it itself.
//
// The identifier is minted here rather than taken from a caller (#617
// removed the Identity Platform uid that used to fill this role): a
// portal_-prefixed random id, the same shape portalaccount.NewIdentifier
// mints in the real accept-invite path.
export function seedClientPortalUser(signInAddress: string, clientID: string) {
	const identifier = `portal_${randomUUID()}`;
	execSQL(
		`INSERT INTO portal_accounts (identifier, sign_in_address) VALUES (${sqlLiteral(identifier)}, ${sqlLiteral(signInAddress)})`
	);
	execSQL(`INSERT INTO client_portal_users (identity_uid, client_id, state) VALUES (${sqlLiteral(identifier)}, ${sqlLiteral(clientID)}, 'accepted')`);
}

/**
 * Seeds a Practice with one Owner and one purchase of five $20.00
 * Credits charged $6.86 of tax, bought a month ago: what an operator's
 * refund in ops draws on (#2481). The stack has no Stripe, so nothing
 * can buy Credits through the API. Returns the Practice's id.
 */
export function seedRefundablePractice(name: string, ownerFirstName: string, ownerLastName: string): string {
	const practiceId = randomUUID();
	const staffId = randomUUID();
	execSQL(
		`INSERT INTO practices (id, name, timezone) VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(name)}, 'America/New_York');
		 INSERT INTO staff (id, identity_uid, first_name, last_name, email, work_state)
		 VALUES (${sqlLiteral(staffId)}, ${sqlLiteral(`refund-owner-${staffId}`)}, ${sqlLiteral(ownerFirstName)}, ${sqlLiteral(ownerLastName)}, ${sqlLiteral(`owner-${staffId}@doula-cloud.invalid`)}, 'NY');
		 INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
		 VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(staffId)}, ARRAY['owner']::practice_role[], 'employee');
		 INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_payment_intent_id, created_at)
		 VALUES (${sqlLiteral(practiceId)}, 'purchase', 5, 2000, 686, ${sqlLiteral(`pi_e2e_${staffId}`)}, now() - interval '1 month');`
	);
	return practiceId;
}

/**
 * Adds `quantity` purchased $20.00 Credits to a Practice that already
 * exists, for a seed that approves more Clients than the founding grant
 * and the signup bonus cover. The stack has no Stripe, so nothing can buy
 * them through the API.
 */
export function seedPurchasedCredits(practiceId: string, quantity: number): void {
	execSQL(
		`INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_payment_intent_id, created_at)
		 VALUES (${sqlLiteral(practiceId)}, 'purchase', ${quantity}, 2000, 0, ${sqlLiteral(`pi_seed_${randomUUID()}`)}, now());`
	);
}

/**
 * Seeds a Practice with staffCount Staff and no Credits, the roster a
 * founding grant in ops is sized from (#2482). Returns the Practice's id.
 */
export function seedPracticeWithStaff(name: string, staffCount: number): string {
	const practiceId = randomUUID();
	const statements = [
		`INSERT INTO practices (id, name, timezone) VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(name)}, 'America/New_York');`
	];
	for (let index = 0; index < staffCount; index++) {
		const staffId = randomUUID();
		statements.push(
			`INSERT INTO staff (id, identity_uid, first_name, last_name, email, work_state)
			 VALUES (${sqlLiteral(staffId)}, ${sqlLiteral(`grant-staff-${staffId}`)}, 'Staff', ${sqlLiteral(String(index + 1))}, ${sqlLiteral(`staff-${staffId}@doula-cloud.invalid`)}, 'NY');
			 INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
			 VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(staffId)}, ARRAY[${sqlLiteral(index === 0 ? 'owner' : 'doula')}]::practice_role[], 'employee');`
		);
	}
	execSQL(statements.join('\n'));
	return practiceId;
}

export function seedConsentWithdrawal(practiceId: string): void {
	const practice = sqlLiteral(practiceId);
	execSQL(
		`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at, enrollment_id)
		 VALUES (${practice}, 'medicaid-ny', 'claims', 'live', now(), now(), ${sqlLiteral(`enr-live-${practiceId}`)}),
		        (${practice}, 'medicaid-ny', 'remittance', 'provider_action_required', now(), now(), ${sqlLiteral(`enr-waiting-${practiceId}`)});
		 INSERT INTO clearinghouse_providers (practice_id, provider_id) VALUES (${practice}, 'prv-seed-' || ${practice});
		 INSERT INTO clearinghouse_consent_withdrawals (practice_id, withdrawn_by, withdrawn_at)
		 SELECT practice_id, staff_id, now() FROM practice_memberships WHERE practice_id = ${practice} AND 'owner' = ANY (roles) LIMIT 1;`
	);
}

/**
 * Marks a seeded Practice's Deletion finalized, so ops lists it on the
 * Deleted list (#2475). The request names the Practice's Owner as who
 * asked, since a request carries all three of its facts (00172).
 */
export function finalizePracticeDeletion(practiceId: string): void {
	execSQL(
		`UPDATE practices p SET deletion_requested_at = now() - interval '30 days', deletion_finalize_at = now(), deleted_at = now(),
		        deletion_requested_by = (SELECT pm.staff_id FROM practice_memberships pm WHERE pm.practice_id = p.id AND 'owner' = ANY (pm.roles) ORDER BY pm.staff_id LIMIT 1)
		  WHERE p.id = ${sqlLiteral(practiceId)};`
	);
}

/**
 * Seeds a piece of Feedback a Client of the Practice sent from the
 * Portal, whose GitHub issue dead-lettered once its retries ran out:
 * what ops's Feedback list shows first (#2478). Returns the piece's id.
 */
export function seedDeadLetteredClientFeedback(practiceId: string, clientName: string, text: string): string {
	const feedbackId = randomUUID();
	const clientId = randomUUID();
	const portal = `portal_${randomUUID()}`;
	execSQL(
		`INSERT INTO clients (id, practice_id, given_name, email) VALUES (${sqlLiteral(clientId)}, ${sqlLiteral(practiceId)}, ${sqlLiteral(clientName)}, ${sqlLiteral(`${clientId}@doula-cloud.invalid`)});
		 INSERT INTO portal_accounts (identifier, sign_in_address) VALUES (${sqlLiteral(portal)}, ${sqlLiteral(`${portal}@doula-cloud.invalid`)});
		 INSERT INTO feedback (id, kind, text, page_url, route_id, app_build, screen_width, browser, portal_account, practice_id, client_id, sent_at)
		 VALUES (${sqlLiteral(feedbackId)}, 'not_working', ${sqlLiteral(text)}, '/portal', '/portal', 'e2e-build', 320, 'Chrome 130', ${sqlLiteral(portal)}, ${sqlLiteral(practiceId)}, ${sqlLiteral(clientId)}, now());
		 INSERT INTO feedback_issue_outbox (feedback_id, status, attempt_count, last_error, dead_letter_reason)
		 VALUES (${sqlLiteral(feedbackId)}, 'dead_lettered', 8, '401 Bad credentials', 'retries_exhausted');`
	);
	return feedbackId;
}

/**
 * Seeds a low-Credit email to the Practice's Owner that failed after its
 * retries, which ops can send again (#4197). Returns the outbox row's id.
 */
export function seedFailedOutboxRow(practiceId: string): string {
	const rowId = randomUUID();
	execSQL(
		`INSERT INTO low_credit_outbox (id, practice_id, status, attempt_count, last_error, dead_letter_reason, dead_lettered_at)
		 VALUES (${sqlLiteral(rowId)}, ${sqlLiteral(practiceId)}, 'dead_lettered', 5, '503 from Mailgun', 'retries_exhausted', now());`
	);
	return rowId;
}

/**
 * Seeds a question the Q&A answered, asked just after previousId when one
 * is given (#4579). Returns its id.
 */
export function seedQuestion(question: string, answer: string, previousId?: string): string {
	const id = randomUUID();
	execSQL(
		`INSERT INTO qa_questions (id, question, answer, pages, asked_at, kind, outcome, source_version, previous_id)
		 VALUES (${sqlLiteral(id)}, ${sqlLiteral(question)}, ${sqlLiteral(answer)}, ARRAY['/pricing'], now(), 'product', 'answered', 'e2e', ${previousId === undefined ? 'NULL' : sqlLiteral(previousId)});`
	);
	return id;
}

/**
 * How many times ops recorded a read of one piece of Feedback (#2478).
 */
export function countFeedbackReads(feedbackId: string): number {
	return Number(
		querySQLValue(
			`SELECT count(*) FROM operator_acts WHERE action = 'feedback_read' AND subject_kind = 'feedback' AND subject_id = ${sqlLiteral(feedbackId)}`
		)
	);
}

/**
 * Seeds a Staff member on identityUID, an Identity Platform account the
 * caller has already made, at one new Practice per name: whose
 * two-factor authentication an operator resets in ops (#2483). Returns
 * the Staff member's id.
 */
export function seedStaffAtPractices(identityUID: string, firstName: string, lastName: string, practiceNames: string[]): string {
	const staffId = randomUUID();
	const statements = [
		`INSERT INTO staff (id, identity_uid, first_name, last_name, email, work_state)
		 VALUES (${sqlLiteral(staffId)}, ${sqlLiteral(identityUID)}, ${sqlLiteral(firstName)}, ${sqlLiteral(lastName)}, ${sqlLiteral(`staff-${staffId}@doula-cloud.invalid`)}, 'NY');`
	];
	for (const name of practiceNames) {
		const practiceId = randomUUID();
		statements.push(
			`INSERT INTO practices (id, name, timezone) VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(name)}, 'America/New_York');
			 INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
			 VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(staffId)}, ARRAY['owner']::practice_role[], 'employee');`
		);
	}
	execSQL(statements.join('\n'));
	return staffId;
}

/**
 * Gives an existing Staff member an Owner membership at one more new
 * Practice, and forgets the Practice she last used, so `/` has to ask
 * which one (#3586).
 */
export function seedSecondPractice(staffId: string, name: string): void {
	const practiceId = randomUUID();
	execSQL(
		`INSERT INTO practices (id, name, timezone) VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(name)}, 'America/New_York');
		 INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
		 VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(staffId)}, ARRAY['owner']::practice_role[], 'employee');
		 UPDATE staff SET last_practice_id = NULL WHERE id = ${sqlLiteral(staffId)};`
	);
}

// Seeds an Engagement directly: #397 decoupled Client creation from
// Engagement creation (ADR-0017 -- an Engagement now comes from a
// separate Engagement Request, not built yet), so POST .../clients no
// longer returns an engagementId for e2e specs that need one to reach an
// Engagement-scoped screen or endpoint.
export function seedEngagement(clientId: string, practiceId: string, status = 'intake', kind = 'birth'): string {
	const engagementId = randomUUID();
	execSQL(
		`INSERT INTO engagements (id, client_id, practice_id, status, kind) VALUES (${sqlLiteral(engagementId)}, ${sqlLiteral(clientId)}, ${sqlLiteral(practiceId)}, ${sqlLiteral(status)}, ${sqlLiteral(kind)})`
	);
	return engagementId;
}

export const CLAIMS_GROUP_NPI = '1234567893';
export const CLAIMS_DOULA_NPI = '1245319599';

/**
 * What a Practice has to hold before an Owner can bill New York Medicaid
 * that no screen in the Owner's path writes (#3477): the Owner is also the
 * rendering Doula with an NPI, her Program enrollment, her Certification
 * Statement and the group's, the Client's name, date of birth and ZIP code, and the Practice's billing
 * details, with an EIN of its own, because the clearinghouse keeps an NPI and
 * EIN for the one Practice that registered it. The path itself, from the agreement to the 835, goes through the
 * screens.
 */
export function seedClaimsBillingFacts(practiceId: string, staffId: string, clientId: string): void {
	const practice = sqlLiteral(practiceId);
	const staff = sqlLiteral(staffId);
	execSQL(
		`UPDATE practices SET billing_name = 'Riverside Doulas LLC', billing_npi = '${CLAIMS_GROUP_NPI}', billing_ein = '12' || lpad((abs(hashtext(id::text)::bigint) % 10000000)::text, 7, '0'),
		        billing_address_line1 = '1 Main Street', billing_address_locality = 'Rochester', billing_address_region = 'NY',
		        billing_address_postal_code = '14604-0001', billing_phone = '585-555-0100' WHERE id = ${practice};
		 UPDATE staff SET npi = '${CLAIMS_DOULA_NPI}' WHERE id = ${staff};
		 UPDATE clients SET family_name = 'Okafor', date_of_birth = '1992-04-01', address_line1 = '2 Test Street', address_locality = 'Rochester', address_region = 'NY', address_postal_code = '14604' WHERE id = ${sqlLiteral(clientId)};
		 UPDATE practice_memberships SET roles = array_append(roles, 'doula'::practice_role)
		  WHERE practice_id = ${practice} AND staff_id = ${staff};
		 INSERT INTO certification_statements (practice_id, membership_id, signed_on)
		 SELECT ${practice}, id, (sim.now() AT TIME ZONE 'America/New_York')::date - 30
		   FROM practice_memberships WHERE practice_id = ${practice} AND staff_id = ${staff};
		 INSERT INTO certification_statements (practice_id, group_npi, signed_on)
		 VALUES (${practice}, '${CLAIMS_GROUP_NPI}', (sim.now() AT TIME ZONE 'America/New_York')::date - 30);
		 INSERT INTO program_enrollments (practice_id, membership_id, payer_id, status, effective_from, group_npi)
		 SELECT ${practice}, id, 'medicaid-ny', 'active', (sim.now() AT TIME ZONE 'America/New_York')::date - 30, '${CLAIMS_GROUP_NPI}'
		   FROM practice_memberships WHERE practice_id = ${practice} AND staff_id = ${staff};
		 INSERT INTO practice_claim_charges (practice_id, procedure_code, unit, amount_cents)
		 VALUES (${practice}, 'T1032', 'visit', 12000), (${practice}, 'T1033', 'birth', 90000);`
	);
}

/**
 * A Visit the Doula kept, a number of days ago in the Practice's zone, that
 * lasted minutes: what a Claim line is drafted from. Returns the day of it,
 * as YYYY-MM-DD.
 */
export function seedKeptVisit(engagementId: string, staffId: string, daysAgo: number, minutes: number): string {
	const day = querySQLValue(`SELECT to_char((sim.now() AT TIME ZONE 'America/New_York')::date - ${daysAgo}, 'YYYY-MM-DD')`);
	execSQL(
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, started_at, duration_minutes, place)
		 VALUES (${sqlLiteral(engagementId)}, ${sqlLiteral(staffId)}, '${day} 15:00:00+00', '${day} 15:00:00+00', ${minutes}, 'home')`
	);
	return day;
}

/**
The clearinghouse's ids for the Practice's enrollments, in the order requested.
*/
export function enrollmentIdsOf(practiceId: string): string[] {
	return querySQLValue(
		`SELECT enrollment_id FROM payer_enrollments WHERE practice_id = ${sqlLiteral(practiceId)} ORDER BY requested_at, transaction_type`
	)
		.split('\n')
		.filter(Boolean);
}

/**
The Practice's first enrollment task, by our id.
*/
export function enrollmentTaskIdOf(practiceId: string): string {
	return querySQLValue(`SELECT id FROM payer_enrollment_tasks WHERE practice_id = ${sqlLiteral(practiceId)} LIMIT 1`);
}

/**
A signed Contract on the Engagement, so Send an Invoice has something to bill against.
*/
export function seedSignedContract(engagementId: string, amountCents = 335_000): void {
	execSQL(
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at)
		 VALUES (${sqlLiteral(engagementId)}, 'signed', 'Test prose', ${amountCents}, now(), now())`
	);
}

/**
A signed Contract for 24 hours at $45.00 an hour, so hours can be added to it.
*/
export function seedSignedHourlyContract(engagementId: string): void {
	execSQL(
		`UPDATE engagements SET kind = 'postpartum' WHERE id = ${sqlLiteral(engagementId)};
		 INSERT INTO contracts (engagement_id, status, prose, amount_cents, postpartum_minutes, hourly_cents, sent_at, signed_at)
		 VALUES (${sqlLiteral(engagementId)}, 'signed', 'Test prose', 108000, 1440, 4500, now(), now())`
	);
}

/**
The Visits kept on an Engagement, newest first.
*/
export function keptVisitIdsOf(engagementId: string): string[] {
	return querySQLValue(
		`SELECT id FROM visits WHERE engagement_id = ${sqlLiteral(engagementId)} AND started_at IS NOT NULL ORDER BY started_at DESC`
	)
		.split('\n')
		.filter(Boolean);
}

/**
Moves every day a Claim on the Engagement counts from back (its services, its sends and its payments), so the period its records are held for has ended.
*/
export function backdateClaims(engagementId: string, day: string): void {
	const on = `${sqlLiteral(day)}::date`;
	const claims = `SELECT id FROM claims WHERE engagement_id = ${sqlLiteral(engagementId)}`;
	execSQL(
		`BEGIN;
		 SET LOCAL session_replication_role = replica;
		 UPDATE claims SET paid_on = ${on} WHERE id IN (${claims});
		 UPDATE claim_payments SET paid_on = ${on} WHERE claim_id IN (${claims});
		 UPDATE claim_submissions SET created_at = ${on}, sent_at = ${on} WHERE claim_id IN (${claims});
		 UPDATE claim_lines SET service_date = ${on} WHERE version_id IN (SELECT id FROM claim_versions WHERE claim_id IN (${claims}));
		 COMMIT`
	);
}

/**
 * Gives a Practice a made-up Stripe account, which POST
 * .../payments/connect can only do by asking Stripe. The BFF reads an id
 * that starts this way as connected (stackswitch.ConnectedAccounts).
 * Returns the id.
 */
export function seedStripeAccount(practiceId: string): string {
	const accountId = `acct_e2e_${practiceId.replaceAll('-', '')}`;
	execSQL(`UPDATE practices SET stripe_connect_account_id = ${sqlLiteral(accountId)} WHERE id = ${sqlLiteral(practiceId)}`);
	return accountId;
}

/**
The simulated instant, in whole seconds since the epoch: what a signed webhook is stamped with.
*/
export function simulatedEpochSeconds(): number {
	return Number(querySQLValue('SELECT floor(extract(epoch FROM sim.now()))::bigint'));
}

/**
 * Seeds an Invoice on an Engagement directly (#1564): the e2e stack has no
 * Stripe, so nothing can raise one through the API. It hangs off the
 * Engagement's existing Contract, or a signed one it inserts when there is
 * none, so a spec that already created a Contract through the API and one
 * that did not both work. A `paymentIntentId` puts the Invoice on the Stripe
 * rail; leaving it out is a by-hand Invoice (a NULL is the flag). The
 * reference is her Invoice number. Returns the Invoice's id.
 */
export function seedInvoice(
	practiceId: string,
	engagementId: string,
	{
		status = 'open',
		amountCents = 335_000,
		reference,
		paymentIntentId
	}: { status?: string; amountCents?: number; reference: string; paymentIntentId?: string }
): string {
	const invoiceId = randomUUID();
	const engagement = sqlLiteral(engagementId);
	execSQL(
		`WITH existing AS (SELECT id FROM contracts WHERE engagement_id = ${engagement} LIMIT 1),
		 made AS (
		   INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at)
		   SELECT ${engagement}, 'signed', 'Test prose', ${amountCents}, now(), now() WHERE NOT EXISTS (SELECT 1 FROM existing) RETURNING id
		 )
		 INSERT INTO invoices (id, practice_id, contract_id, stripe_payment_intent_id, status, amount_cents, currency, reference, due_at, paid_at, billing_mode)
		 SELECT ${sqlLiteral(invoiceId)}::uuid, ${sqlLiteral(practiceId)}, (SELECT id FROM existing UNION ALL SELECT id FROM made LIMIT 1),
		   ${paymentIntentId === undefined ? 'NULL' : sqlLiteral(paymentIntentId)}, ${sqlLiteral(status)}::invoice_status,
		   ${amountCents}, 'usd', ${sqlLiteral(reference)}, now() + interval '30 days',
		   ${status === 'paid' ? 'now()' : 'NULL'}, ${paymentIntentId === undefined ? "'by_hand'" : "'stripe'"}::practice_billing_mode`
	);
	return invoiceId;
}

/**
 * Seeds a cash Payment on an Invoice directly (#3394): what a Superbill's
 * amount paid sums, and what seedInvoice's `paid` status alone does not
 * carry. Returns the Payment's id.
 */
export function seedCashPayment(invoiceId: string, amountCents: number): string {
	const paymentId = randomUUID();
	execSQL(
		`INSERT INTO payments (id, invoice_id, amount_cents, paid_at, kind, method)
		 VALUES (${sqlLiteral(paymentId)}::uuid, ${sqlLiteral(invoiceId)}, ${amountCents}, now(), 'manual', 'cash')`
	);
	return paymentId;
}

/**
 * Moves one Invoice's raising and due date back by `days` past its terms,
 * so it reads as overdue today (#1994's demo Practice). An Invoice's
 * due_at is written once, from the Practice's payment terms at the moment
 * it is raised (payments.invoiceDueAt), and no endpoint can raise one in
 * the past -- the same reason seedInvoice above writes its row directly.
 * Everything else about the Invoice came through the API; this moves only
 * the two instants, keeping their 30-day gap.
 */
export function backdateInvoice(invoiceId: string, days: number): void {
	backdateInvoices([{ invoiceId, days }]);
}

/**
 * backdateInvoice for many Invoices in one statement: each container exec
 * costs about a second, and the demo book backdates dozens.
 */
export function backdateInvoices(moves: readonly { invoiceId: string; days: number }[]): void {
	if (moves.length === 0) return;
	for (const { days } of moves) {
		if (!Number.isSafeInteger(days) || days <= 0) {
			throw new Error(`stack: invalid day count ${days}`);
		}
	}
	const rows = moves.map(({ invoiceId, days }) => `(${sqlLiteral(invoiceId)}::uuid, interval '${days + 30} days')`).join(', ');
	execSQL(
		`UPDATE invoices SET created_at = invoices.created_at - moved.shift, due_at = invoices.due_at - moved.shift FROM (VALUES ${rows}) AS moved(id, shift) WHERE invoices.id = moved.id`
	);
}

/**
 * Puts by-hand Invoices on the Stripe rail without calling Stripe: sets a
 * stripe_payment_intent_id, which is what the Invoices list reads as "Stripe", and,
 * for `paymentOnItsWay`, payment_processing_since, which
 * payment_intent.processing writes (#2225). The by-hand rail cannot reach
 * either state and the seed must not call Stripe (#2844). The id is not in
 * Stripe's format, so nothing could mistake it for a real Invoice; only an
 * open Invoice may carry a payment on its way (00167's CHECKs). An Invoice's
 * billing mode is fixed at raising (00207's trigger), and a seeded Practice
 * has no connected account to raise by card, so the one UPDATE runs with
 * triggers off as the database superuser.
 */
export function seedStripeRail(invoices: readonly { invoiceId: string; paymentOnItsWay: boolean }[]): void {
	if (invoices.length === 0) return;
	const rows = invoices
		.map(({ invoiceId, paymentOnItsWay }) => `(${sqlLiteral(invoiceId)}::uuid, ${paymentOnItsWay ? 'now()' : 'NULL::timestamptz'})`)
		.join(', ');
	execSQL(
		`BEGIN; SET LOCAL session_replication_role = replica; UPDATE invoices SET billing_mode = 'stripe', stripe_payment_intent_id = 'demo-seed-' || invoices.id::text, payment_processing_since = marked.since FROM (VALUES ${rows}) AS marked(id, since) WHERE invoices.id = marked.id AND invoices.status = 'open'; COMMIT;`
	);
}

/**
 * Moves an Engagement's start `days` into the past, so a Client with two
 * Engagements reads them apart by date (seed:scenario's
 * returning-postpartum-client). An Engagement starts when it is approved,
 * at the clock's now, and no endpoint starts one in the past.
 */
export function backdateEngagementStart(engagementId: string, days: number): void {
	if (!Number.isSafeInteger(days) || days <= 0) {
		throw new Error(`stack: invalid day count ${days}`);
	}
	execSQL(`UPDATE engagements SET created_at = created_at - interval '${days} days' WHERE id = ${sqlLiteral(engagementId)}`);
}

/**
 * Lets Offers lapse: each is moved back 30 days, past its seven, and recorded
 * as expired on its own expires_at, as the BFF records a lapse. An Offer
 * lapses with time and no endpoint ends one early.
 */
export function lapseOffers(offerIds: readonly string[]): void {
	if (offerIds.length === 0) return;
	const ids = offerIds.map((id) => `${sqlLiteral(id)}::uuid`).join(', ');
	execSQL(
		`UPDATE engagement_offers SET offered_at = offered_at - interval '30 days', expires_at = expires_at - interval '30 days', state = 'expired', decided_at = expires_at - interval '30 days', decided_by_kind = 'lapse' WHERE id IN (${ids}) AND state = 'offered'`
	);
}

/**
 * Writes the Note on each Engagement's approved Request, the words typed when
 * the work was started, for Clients the seed added without one.
 */
export function seedStartNotes(notes: readonly { engagementId: string; note: string }[]): void {
	if (notes.length === 0) return;
	const rows = notes.map(({ engagementId, note }) => `(${sqlLiteral(engagementId)}::uuid, ${sqlLiteral(note)})`).join(', ');
	execSQL(
		`UPDATE engagement_requests SET note = written.note FROM (VALUES ${rows}) AS written(engagement_id, note) WHERE engagement_requests.engagement_id = written.engagement_id`
	);
}

// Takes an Engagement's due date away. The BFF starts no birth without one
// (#1614), but the column is nullable and the screens still have to say what a
// birth with none looks like.
export function clearDueDate(engagementId: string): void {
	execSQL(`UPDATE engagements SET due_date = NULL WHERE id = ${sqlLiteral(engagementId)}::uuid`);
}

/**
 * Moves each Engagement's start and live Contract back `days`, with its sent, opened, signed
 * and voided instants and the Activity rows of its own lifecycle (created,
 * priced, edited, sent, opened, signed, voided), so the Contracts list reads a
 * Contract waiting since that day. A Contract is made
 * at the clock's now and no endpoint makes one in the past. A void request's
 * Activity is not touched: backdateVoidRequests moves it.
 */
export function backdateContracts(moves: readonly { engagementId: string; days: number; signedAfter?: number }[]): void {
	if (moves.length === 0) return;
	for (const { days, signedAfter = 0 } of moves) {
		if (!Number.isSafeInteger(days) || days <= 0 || !Number.isSafeInteger(signedAfter) || signedAfter < 0 || signedAfter >= days) {
			throw new Error(`stack: invalid day count ${days} with signing ${signedAfter} days after`);
		}
	}
	const rows = moves
		.map(({ engagementId, days, signedAfter = 0 }) => `(${sqlLiteral(engagementId)}::uuid, interval '${days} days', interval '${signedAfter} days')`)
		.join(', ');
	execSQL(
		`WITH moved(engagement_id, shift, wait) AS (VALUES ${rows}),
		 engagement_moved AS (
		   UPDATE engagements SET created_at = engagements.created_at - moved.shift
		   FROM moved WHERE engagements.id = moved.engagement_id
		 ),
		 windows AS (
		   SELECT c.engagement_id, c.created_at AS lo, c.status,
		          COALESCE(LEAD(c.created_at) OVER (PARTITION BY c.engagement_id ORDER BY c.created_at, c.id), 'infinity'::timestamptz) AS hi
		   FROM contracts c WHERE c.engagement_id IN (SELECT engagement_id FROM moved)
		 ),
		 activity_moved AS (
		   UPDATE activity SET created_at = activity.created_at - moved.shift + CASE WHEN activity.action = 'contract_signed' THEN moved.wait ELSE interval '0' END
		   FROM moved, windows
		   WHERE activity.subject_kind = 'engagement'
		     AND activity.subject_id = moved.engagement_id
		     AND windows.engagement_id = moved.engagement_id AND windows.status <> 'voided'
		     AND activity.created_at >= windows.lo AND activity.created_at < windows.hi
		     AND activity.action IN ('contract_created', 'contract_priced', 'contract_edited', 'contract_sent', 'contract_opened', 'contract_signed', 'contract_voided')
		 )
		 UPDATE contracts SET created_at = contracts.created_at - moved.shift,
		   sent_at = contracts.sent_at - moved.shift,
		   signed_at = contracts.signed_at - moved.shift + moved.wait,
		   voided_at = contracts.voided_at - moved.shift,
		   opened_at = contracts.opened_at - moved.shift
		 FROM moved WHERE contracts.engagement_id = moved.engagement_id AND contracts.status <> 'voided'`
	);
}

/**
 * Moves open void requests back `days`, with the Activity row that recorded
 * each ask. A request is made at the clock's now.
 */
export function backdateVoidRequests(moves: readonly { requestId: string; days: number }[]): void {
	if (moves.length === 0) return;
	for (const { days } of moves) {
		if (!Number.isSafeInteger(days) || days <= 0) {
			throw new Error(`stack: invalid day count ${days}`);
		}
	}
	const rows = moves.map(({ requestId, days }) => `(${sqlLiteral(requestId)}::uuid, interval '${days} days')`).join(', ');
	execSQL(
		`WITH moved(id, shift) AS (VALUES ${rows}),
		 asked AS (
		   UPDATE contract_void_requests SET created_at = contract_void_requests.created_at - moved.shift
		   FROM moved WHERE contract_void_requests.id = moved.id AND contract_void_requests.status = 'open'
		   RETURNING contract_void_requests.engagement_id, contract_void_requests.requested_by,
		             contract_void_requests.created_at + moved.shift AS asked_at, moved.shift
		 )
		 UPDATE activity SET created_at = activity.created_at - asked.shift
		 FROM asked
		 WHERE activity.subject_id = asked.engagement_id AND activity.action = 'contract_void_requested'
		   AND activity.actor_staff_id = asked.requested_by AND activity.created_at = asked.asked_at`
	);
}

/**
 * Moves the mail each Engagement's Contract queued or sent back `days`, so a
 * Sent Contract was not emailed today and Remind is open to it again.
 */
export function backdateContractNotices(moves: readonly { engagementId: string; days: number }[]): void {
	if (moves.length === 0) return;
	const rows = moves.map(({ engagementId, days }) => `(${sqlLiteral(engagementId)}::uuid, interval '${days} days')`).join(', ');
	execSQL(
		`WITH moved(engagement_id, shift) AS (VALUES ${rows})
		 UPDATE contract_notice_outbox o SET created_at = o.created_at - moved.shift,
		   sent_at = o.sent_at - moved.shift, next_attempt_at = o.next_attempt_at - moved.shift
		 FROM moved, contracts c WHERE c.id = o.contract_id AND c.engagement_id = moved.engagement_id`
	);
}

/**
 * Leaves each Engagement's queued reminder failing its sends: tried twice,
 * the next try a day off, so the drain leaves it pending and Remind reads
 * as on its way.
 */
export function holdQueuedReminders(engagementIds: readonly string[]): void {
	if (engagementIds.length === 0) return;
	const ids = engagementIds.map((id) => `${sqlLiteral(id)}::uuid`).join(', ');
	execSQL(
		`UPDATE contract_notice_outbox o SET attempt_count = 2, next_attempt_at = sim.now() + interval '1 day',
		   last_error = 'mail service did not answer'
		 FROM contracts c WHERE c.id = o.contract_id AND o.kind = 'reminder' AND o.status = 'pending'
		   AND c.engagement_id IN (${ids})`
	);
}

// How a Client's portal access came to be closed to a reminder.
export type LostPortalAccess = 'not_invited' | 'invite_lost' | 'no_access' | 'erased';

/**
 * Closes the portal to each Client after her Contract was sent: her invite
 * row gone, her invite lapsed, or her access refused because she signs in
 * through another record. No endpoint does these to a Client who already
 * holds a Sent Contract, so the rows are written.
 */
export function losePortalAccess(moves: readonly { clientId: string; how: LostPortalAccess }[]): void {
	for (const { clientId, how } of moves) {
		const client = sqlLiteral(clientId);
		const change = {
			not_invited: `DELETE FROM portal_invite_outbox WHERE client_portal_user_id IN (SELECT id FROM client_portal_users WHERE client_id = ${client}::uuid); DELETE FROM client_portal_users WHERE client_id = ${client}::uuid`,
			invite_lost: `UPDATE client_portal_users SET invite_token_expires_at = sim.now() - interval '1 day' WHERE client_id = ${client}::uuid`,
			no_access: `UPDATE client_portal_users SET state = 'refused', access_refused_at = sim.now() WHERE client_id = ${client}::uuid`,
			erased: `SELECT redact_client_record(${client}::uuid, sim.now(), 'system', NULL); UPDATE client_portal_users SET state = 'revoked', invite_token = NULL, invite_token_expires_at = NULL, access_refused_at = NULL, revoked_at = sim.now(), revoke_reason = 'client_erased' WHERE client_id = ${client}::uuid AND state = 'invited'`
		}[how];
		execSQL(change);
	}
}

/**
 * A moment in the past (or, with a negative `daysAgo`, ahead) as a Practice
 * reads it: the day counted back from the stack's today, the time on that
 * day's clock in the Practice's zone.
 */
export interface ThenInPracticeZone {
	daysAgo: number;
	time: `${number}:${number}` | `${number}:${number}:${number}`;
}

/**
 * One Engagement's history, as the Engagement record reads it. Every list is
 * in the order the seed made its rows, which is how each row finds its
 * moment: the nth row of an Activity action, the nth Message, the nth Visit,
 * the nth Invoice.
 */
export interface EngagementHistory {
	engagementId: string;
	startedAt: ThenInPracticeZone;
	firstDoulaAttachedAt: ThenInPracticeZone;
	portalInvitedAt?: ThenInPracticeZone;
	contract: { createdAt: ThenInPracticeZone; sentAt: ThenInPracticeZone; signedAt?: ThenInPracticeZone };
	// An Activity row not listed keeps the moment it was made.
	activity: readonly { action: string; nth: number; at: ThenInPracticeZone }[];
	messages: readonly ThenInPracticeZone[];
	// Only the Visits listed move; a Visit with no `scheduledAt` keeps its day.
	visits: readonly { loggedAt: ThenInPracticeZone; scheduledAt?: ThenInPracticeZone }[];
	plans: Readonly<Partial<Record<'birth_plan' | 'care_plan', { startedAt: ThenInPracticeZone; changedAt: ThenInPracticeZone }>>>;
	invoices: readonly { raisedAt: ThenInPracticeZone; dueAt: ThenInPracticeZone; paidAt?: ThenInPracticeZone }[];
}

function values(rows: readonly string[]): string {
	return rows.join(', ');
}

function sqlInstant({ daysAgo, time }: ThenInPracticeZone): string {
	if (!Number.isSafeInteger(daysAgo) || !/^\d{1,2}:\d{2}(:\d{2})?$/.test(time)) {
		throw new Error(`stack: invalid moment ${daysAgo} days ago at ${time}`);
	}
	return `((date_trunc('day', sim.now() AT TIME ZONE 'America/New_York') - make_interval(days => ${daysAgo}) + time '${time}') AT TIME ZONE 'America/New_York')`;
}

/**
 * Gives one Engagement a history longer than the seed's own instant: its
 * start, Portal invitation, Contract, Activity, Messages, Visits, Plans,
 * Invoices and payments each moved to the moment `history` names. No endpoint
 * writes in the past (backdateInvoice says why), so the Engagement record of
 * a seeded Client otherwise reads "just now" on every row. Activity rows the
 * history does not list, such as an on-call narrowing made after it, keep
 * their own moment.
 */
export function backdateEngagementHistory(history: EngagementHistory): void {
	const engagement = sqlLiteral(history.engagementId);
	const statements = [
		`UPDATE engagements SET created_at = ${sqlInstant(history.startedAt)} WHERE id = ${engagement}`,
		`UPDATE engagement_attachments SET attached_at = ${sqlInstant(history.firstDoulaAttachedAt)}
		 WHERE id = (SELECT id FROM engagement_attachments WHERE engagement_id = ${engagement} ORDER BY attached_at, id LIMIT 1)`,
		history.portalInvitedAt &&
			`UPDATE client_portal_users SET created_at = ${sqlInstant(history.portalInvitedAt)}
		 WHERE client_id = (SELECT client_id FROM engagements WHERE id = ${engagement})`,
		`UPDATE contracts SET created_at = ${sqlInstant(history.contract.createdAt)}, sent_at = ${sqlInstant(history.contract.sentAt)}${history.contract.signedAt ? `, signed_at = ${sqlInstant(history.contract.signedAt)}` : ''}
		 WHERE engagement_id = ${engagement} AND status = ${history.contract.signedAt ? "'signed'" : "'sent'"}`,
		`UPDATE contract_notice_outbox o SET created_at = c.sent_at, sent_at = CASE WHEN o.sent_at IS NOT NULL THEN c.sent_at END, next_attempt_at = c.sent_at
		 FROM contracts c WHERE c.id = o.contract_id AND c.engagement_id = ${engagement}`,
		history.activity.length > 0 &&
			`WITH numbered AS (
		   SELECT id, action, row_number() OVER (PARTITION BY action ORDER BY created_at, id) AS nth
		   FROM activity WHERE subject_kind = 'engagement' AND subject_id = ${engagement}
		 ), moved(action, nth, at) AS (VALUES ${values(history.activity.map(({ action, nth, at }) => `(${sqlLiteral(action)}, ${nth}, ${sqlInstant(at)})`))})
		 UPDATE activity SET created_at = moved.at FROM numbered JOIN moved ON moved.action = numbered.action AND moved.nth = numbered.nth WHERE activity.id = numbered.id`,
		history.messages.length > 0 &&
			`WITH numbered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS nth FROM messages WHERE engagement_id = ${engagement}),
		 moved(nth, at) AS (VALUES ${values(history.messages.map((at, index) => `(${index + 1}, ${sqlInstant(at)})`))})
		 UPDATE messages SET created_at = moved.at FROM numbered JOIN moved ON moved.nth = numbered.nth WHERE messages.id = numbered.id`,
		history.visits.length > 0 &&
			`WITH numbered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS nth FROM visits WHERE engagement_id = ${engagement}),
		 moved(nth, logged_at, scheduled_at) AS (VALUES ${values(history.visits.map(({ loggedAt, scheduledAt }, index) => `(${index + 1}, ${sqlInstant(loggedAt)}, ${scheduledAt ? sqlInstant(scheduledAt) : 'NULL::timestamptz'})`))})
		 UPDATE visits SET created_at = moved.logged_at, scheduled_at = COALESCE(moved.scheduled_at, visits.scheduled_at)
		 FROM numbered JOIN moved ON moved.nth = numbered.nth WHERE visits.id = numbered.id`,
		Object.keys(history.plans).length > 0 &&
			`WITH moved(plan_type, started_at, changed_at) AS (VALUES ${values(Object.entries(history.plans).map(([plan, { startedAt, changedAt }]) => `(${sqlLiteral(plan)}::plan_type, ${sqlInstant(startedAt)}, ${sqlInstant(changedAt)})`))})
		 UPDATE plan_instances SET created_at = moved.started_at, changed_at = moved.changed_at FROM moved
		 WHERE plan_instances.engagement_id = ${engagement} AND plan_instances.plan_type = moved.plan_type`,
		history.invoices.length > 0 &&
			`WITH numbered AS (
		   SELECT i.id, row_number() OVER (ORDER BY i.created_at, i.id) AS nth
		   FROM invoices i JOIN contracts c ON c.id = i.contract_id WHERE c.engagement_id = ${engagement}
		 ), moved(nth, raised_at, due_at, paid_at) AS (VALUES ${values(history.invoices.map(({ raisedAt, dueAt, paidAt }, index) => `(${index + 1}, ${sqlInstant(raisedAt)}, ${sqlInstant(dueAt)}, ${paidAt ? sqlInstant(paidAt) : 'NULL::timestamptz'})`))}),
		 paid AS (
		   UPDATE payments SET paid_at = moved.paid_at, created_at = moved.paid_at
		   FROM numbered JOIN moved ON moved.nth = numbered.nth WHERE payments.invoice_id = numbered.id AND moved.paid_at IS NOT NULL
		 )
		 UPDATE invoices SET created_at = moved.raised_at, due_at = moved.due_at, paid_at = CASE WHEN invoices.status = 'paid' THEN moved.paid_at END
		 FROM numbered JOIN moved ON moved.nth = numbered.nth WHERE invoices.id = numbered.id`
	].filter((statement) => typeof statement === 'string');
	execSQL(statements.join(';\n'));
}

/**
 * Moves Clients' own rows back: when each was added, and the moments of the
 * Client's activity rows in the order they were made, which is how a record's
 * History reads its ages. No endpoint writes in the past. A row not listed
 * keeps its moment. `mergedAt` is the moment a closed record was joined into
 * another, which the survivor's Activity reads as when it was joined.
 */
export function backdateClients(
	moves: readonly {
		clientId: string;
		addedAt: ThenInPracticeZone;
		activity: readonly ThenInPracticeZone[];
		mergedAt?: ThenInPracticeZone;
	}[]
): void {
	const statements = moves.map(({ clientId, addedAt, activity, mergedAt }) => {
		const client = sqlLiteral(clientId);
		const moved = activity.map((at, index) => `(${index + 1}, ${sqlInstant(at)})`);
		const added = `UPDATE clients SET created_at = ${sqlInstant(addedAt)}${mergedAt ? `, merged_at = ${sqlInstant(mergedAt)}` : ''} WHERE id = ${client}`;
		if (moved.length === 0) return added;
		return `${added};
		 WITH numbered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS nth FROM activity WHERE subject_kind = 'client' AND subject_id = ${client}),
		 moved(nth, at) AS (VALUES ${values(moved)})
		 UPDATE activity SET created_at = moved.at FROM numbered JOIN moved ON moved.nth = numbered.nth WHERE activity.id = numbered.id`;
	});
	if (statements.length > 0) execSQL(statements.join(';\n'));
}

/**
 * Dates the Activity the BFF wrote on every backdated Engagement to the care.
 * No endpoint writes in the past, so each entry the seed made through the BFF
 * (doula attached, Visits logged, care phase changed, the portal invitation,
 * Invoices raised, Offers, on-call changes, a fee paid) carries the seed's
 * own day and clock time, and so does an entry a whole-day shift moved (the
 * Contract's own). An entry is the seed's when it was written during the run
 * (`seedStartedAt` to now) or sits at a clock time inside the run's window,
 * which a whole-day shift keeps in UTC. It then goes to the day its own row
 * says (a Visit on the day it was held, an Invoice on the day it was raised,
 * a payment on the day it was made) or, with no row to say, to a day in the
 * care ordered by what the entry is, and to a working-day time on that day in
 * the order the seed made it. Nothing lands on the seed's day. An Invoice
 * raised on the seed's day moves with its entry (its due date stays), and an
 * Engagement started at the seed's clock time starts at 9am. Run before
 * backdateClientsToTheirCare, which reads the Engagements' starts.
 */
export function backdateEngagementActivityToTheirCare(seedStartedAt: string): void {
	execSQL(
		`WITH run AS (SELECT ${sqlLiteral(seedStartedAt)}::timestamptz AS started_at, sim.now() AS finished_at),
		 eng AS (
		   SELECT e.id, e.created_at, p.timezone AS zone, run.started_at,
		          (e.created_at AT TIME ZONE p.timezone)::date AS s,
		          (run.finished_at AT TIME ZONE p.timezone)::date AS d,
		          (run.started_at AT TIME ZONE 'UTC')::time - interval '1 minute' AS lo,
		          (run.finished_at AT TIME ZONE 'UTC')::time + interval '1 minute' AS hi
		   FROM engagements e JOIN practices p ON p.id = e.practice_id, run
		   WHERE (e.created_at AT TIME ZONE p.timezone)::date < (run.finished_at AT TIME ZONE p.timezone)::date
		 ),
		 care AS (
		   SELECT eng.*,
		          CASE WHEN eng.created_at >= eng.started_at OR (eng.created_at AT TIME ZONE 'UTC')::time BETWEEN eng.lo AND eng.hi
		               THEN (eng.s + time '09:00') AT TIME ZONE eng.zone ELSE eng.created_at END AS began
		   FROM eng
		 ),
		 numbered AS (
		   SELECT a.id, a.subject_id AS engagement_id, a.action, a.diff, a.created_at,
		          row_number() OVER (PARTITION BY a.subject_id, a.action ORDER BY a.created_at, a.id) AS nth,
		          count(*) OVER (PARTITION BY a.subject_id, a.action) AS total
		   FROM activity a WHERE a.subject_kind = 'engagement' AND a.subject_id IN (SELECT id FROM eng)
		 ),
		 visit_n AS (
		   SELECT v.engagement_id, v.scheduled_at, row_number() OVER (PARTITION BY v.engagement_id ORDER BY v.created_at, v.id) AS nth
		   FROM visits v WHERE v.engagement_id IN (SELECT id FROM eng)
		 ),
		 invoice_n AS (
		   SELECT c.engagement_id, i.id, i.created_at, row_number() OVER (PARTITION BY c.engagement_id ORDER BY i.reference, i.id) AS nth
		   FROM invoices i JOIN contracts c ON c.id = i.contract_id WHERE c.engagement_id IN (SELECT id FROM eng)
		 ),
		 payment_n AS (
		   SELECT c.engagement_id, pay.id, pay.paid_at, row_number() OVER (PARTITION BY c.engagement_id ORDER BY pay.created_at, pay.id) AS nth
		   FROM payments pay JOIN invoices i ON i.id = pay.invoice_id JOIN contracts c ON c.id = i.contract_id
		   WHERE pay.kind = 'manual' AND c.engagement_id IN (SELECT id FROM eng)
		 ),
		 planned AS (
		   SELECT n.id, n.engagement_id, n.action, n.created_at, n.nth, care.zone, care.s, care.d, care.began,
		          (n.created_at >= care.started_at OR (n.created_at AT TIME ZONE 'UTC')::time BETWEEN care.lo AND care.hi
		             OR (n.action = 'engagement_created' AND care.began <> care.created_at)) AS moves,
		          CASE
		            WHEN (n.created_at AT TIME ZONE care.zone)::date < care.d THEN (n.created_at AT TIME ZONE care.zone)::date
		            WHEN n.action = 'engagement_created' THEN care.s
		            WHEN n.action = 'visit_logged' AND (vn.scheduled_at AT TIME ZONE care.zone)::date BETWEEN care.s AND care.d - 1
		              THEN (vn.scheduled_at AT TIME ZONE care.zone)::date
		            WHEN n.action = 'invoice_raised' AND (inv.created_at AT TIME ZONE care.zone)::date BETWEEN care.s AND care.d - 1
		              THEN (inv.created_at AT TIME ZONE care.zone)::date
		            WHEN n.action = 'payment_recorded' AND pn.paid_at IS NOT NULL
		              AND ${paymentDay('pn')} BETWEEN care.s AND care.d - 1
		              THEN ${paymentDay('pn')}
		            WHEN n.action IN ('payment_reversed', 'payment_refunded') AND tgt.paid_at IS NOT NULL
		              AND ${paymentDay('tgt')} BETWEEN care.s AND care.d - 2
		              THEN ${paymentDay('tgt')} + 1
		            WHEN n.action = 'birth_outcome_recorded' AND n.diff->>'pregnancyEndedOnAfter' IS NOT NULL
		              THEN LEAST(GREATEST((n.diff->>'pregnancyEndedOnAfter')::date + 1, care.s), care.d - 1)
		            ELSE care.s + floor((care.d - care.s - 1) * (CASE
		              WHEN n.action = 'doula_attached' THEN CASE WHEN n.nth = 1 THEN 0 ELSE 0.5 END
		              WHEN n.action IN ('portal_account_provisioned', 'portal_invite_sent') THEN 0
		              WHEN n.action IN ('contract_created', 'contract_priced', 'contract_edited') THEN 0.1
		              WHEN n.action = 'care_phase_changed' THEN 0.25
		              WHEN n.action = 'offer_sent' THEN 0.4
		              WHEN n.action IN ('offer_accepted', 'offer_declined', 'offer_withdrawn', 'offer_superseded') THEN 0.5
		              WHEN n.action = 'visit_logged' THEN n.nth::numeric / (n.total + 1)
		              WHEN n.action = 'invoice_raised' THEN 0.55
		              WHEN n.action IN ('invoice_voided', 'invoice_written_off') THEN 0.65
		              WHEN n.action = 'payment_recorded' THEN 0.7
		              WHEN n.action IN ('contract_reminded', 'invoice_reminded', 'doula_taken_off') THEN 0.6
		              WHEN n.action = 'contract_void_requested' THEN 0.65
		              WHEN n.action = 'contract_void_declined' THEN 0.7
		              WHEN n.action = 'contract_voided_by_erasure' THEN 0.8
		              WHEN n.action IN ('on_call_narrowing_changed', 'on_call_rule_changed', 'coverage_gap_created', 'coverage_gap_updated', 'coverage_gap_cleared') THEN 0.75
		              WHEN n.action IN ('payment_reversed', 'payment_refunded') THEN 0.85
		              WHEN n.action = 'contractor_fee_paid' THEN 0.9
		              ELSE 0.5 END))::int
		          END AS day,
		          CASE WHEN n.action = 'visit_logged' AND (vn.scheduled_at AT TIME ZONE care.zone)::date BETWEEN care.s AND care.d - 1
		                AND (n.created_at AT TIME ZONE care.zone)::date >= care.d THEN vn.scheduled_at END AS visit_at
		   FROM numbered n JOIN care ON care.id = n.engagement_id
		   LEFT JOIN visit_n vn ON vn.engagement_id = n.engagement_id AND vn.nth = n.nth AND n.action = 'visit_logged'
		   LEFT JOIN invoice_n inv ON inv.engagement_id = n.engagement_id AND inv.nth = n.nth AND n.action = 'invoice_raised'
		   LEFT JOIN payment_n pn ON pn.engagement_id = n.engagement_id AND pn.nth = n.nth AND n.action = 'payment_recorded'
		   LEFT JOIN payments tgt ON n.action IN ('payment_reversed', 'payment_refunded') AND tgt.id = (n.diff->>'targetPaymentId')::uuid
		 ),
		 slotted AS (
		   SELECT planned.*,
		          row_number() OVER (
		            PARTITION BY planned.engagement_id, planned.day
		            ORDER BY CASE planned.action WHEN 'engagement_created' THEN 0 WHEN 'doula_attached' THEN 1 WHEN 'portal_account_provisioned' THEN 2 WHEN 'portal_invite_sent' THEN 2 ELSE 3 END,
		                     planned.created_at, planned.id) AS k
		   FROM planned WHERE planned.moves
		 ),
		 moment AS (
		   SELECT slotted.id, slotted.engagement_id, slotted.action, slotted.nth,
		          LEAST(
		            COALESCE(
		              slotted.visit_at + interval '90 minutes',
		              (CASE WHEN slotted.day = slotted.s THEN slotted.began ELSE (slotted.day + time '09:00') AT TIME ZONE slotted.zone END)
		                + (slotted.k - 1) * interval '12 minutes'
		                + CASE WHEN slotted.day = slotted.s AND slotted.action <> 'engagement_created' THEN interval '1 minute' ELSE interval '0' END
		            ),
		            (slotted.day + time '23:30') AT TIME ZONE slotted.zone
		          ) AS moved_at
		   FROM slotted
		 ),
		 moved_activity AS (UPDATE activity SET created_at = moment.moved_at FROM moment WHERE activity.id = moment.id RETURNING activity.id),
		 moved_engagements AS (UPDATE engagements SET created_at = care.began FROM care WHERE engagements.id = care.id AND care.began <> care.created_at RETURNING engagements.id)
		 UPDATE invoices SET created_at = moment.moved_at
		 FROM moment JOIN invoice_n ON invoice_n.engagement_id = moment.engagement_id AND invoice_n.nth = moment.nth
		   JOIN care ON care.id = moment.engagement_id
		 WHERE moment.action = 'invoice_raised' AND invoices.id = invoice_n.id AND (invoice_n.created_at AT TIME ZONE care.zone)::date >= care.d`
	);
}

// The day a payment was made on: a date the caller gave is stored as that
// day's midnight UTC and reads as that date, any other instant as its day in
// the Practice's zone.
function paymentDay(payment: string): string {
	return `(CASE WHEN ${payment}.paid_at = date_trunc('day', ${payment}.paid_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
		                        THEN (${payment}.paid_at AT TIME ZONE 'UTC')::date ELSE (${payment}.paid_at AT TIME ZONE care.zone)::date END)`;
}

/**
 * Moves what the seed wrote at its own present back to the care it dated
 * earlier. Each approved request is asked and decided when the work it made
 * started, with the Activity row that says the work started. Each Client
 * whose record is younger than their first care is added at 9am the day
 * before it, and the changes to the record the seed made from
 * `seedStartedAt` on follow, twenty minutes apart, in the order they were
 * made. Run after every other backdate: it reads the moments they set.
 */
export function backdateClientsToTheirCare(seedStartedAt: string): void {
	execSQL(
		`WITH started AS (
		   SELECT r.id, r.engagement_id, e.created_at AS began, r.decided_at - r.requested_at AS waited
		   FROM engagement_requests r JOIN engagements e ON e.id = r.engagement_id
		   WHERE r.state = 'approved' AND r.decided_at > e.created_at
		 ), asked AS (
		   UPDATE engagement_requests SET requested_at = started.began - started.waited, decided_at = started.began
		   FROM started WHERE engagement_requests.id = started.id
		 )
		 UPDATE activity SET created_at = started.began FROM started
		 WHERE activity.subject_kind = 'engagement' AND activity.subject_id = started.engagement_id
		   AND activity.action = 'engagement_created' AND activity.created_at > started.began;
		 WITH care AS (
		   SELECT c.id AS client_id, c.created_at, p.timezone AS zone,
		          LEAST(
		            (SELECT min(e.created_at) FROM engagements e WHERE e.client_id = c.id),
		            (SELECT min(r.requested_at) FROM engagement_requests r WHERE r.client_id = c.id)
		          ) AS began
		   FROM clients c JOIN practices p ON p.id = c.practice_id
		 ), due AS (
		   SELECT client_id, (date_trunc('day', began AT TIME ZONE zone) - interval '1 day' + time '09:00') AT TIME ZONE zone AS added
		   FROM care WHERE began < created_at
		 ), entries AS (
		   SELECT a.id, due.added, row_number() OVER (PARTITION BY a.subject_id ORDER BY a.created_at, a.id) AS nth
		   FROM activity a JOIN due ON due.client_id = a.subject_id
		   WHERE a.subject_kind = 'client' AND (a.action = 'created' OR (a.action = 'updated' AND a.created_at >= ${sqlLiteral(seedStartedAt)}::timestamptz))
		 ), moved AS (
		   UPDATE activity SET created_at = entries.added + (entries.nth - 1) * interval '20 minutes' FROM entries WHERE activity.id = entries.id
		 )
		 UPDATE clients SET created_at = due.added FROM due WHERE clients.id = due.client_id`
	);
}

/**
 * Dates a Client's Notes, which the BFF stamps with the present. `notes` lists
 * them in the order they were written; `changedAt` is set for a note its author
 * corrected, and its Activity entries ("note_added", and "note_changed" in the
 * order of the corrected ones) move with it.
 */
export function backdateClientNotes(
	clientId: string,
	notes: readonly { writtenAt: ThenInPracticeZone; changedAt?: ThenInPracticeZone }[]
): void {
	if (notes.length === 0) return;
	const client = sqlLiteral(clientId);
	const dated = notes.map(
		({ writtenAt, changedAt }, index) =>
			`(${index + 1}, ${sqlInstant(writtenAt)}, ${changedAt ? sqlInstant(changedAt) : 'NULL::timestamptz'})`
	);
	const corrected = notes.flatMap(({ changedAt }) => (changedAt ? [changedAt] : []));
	const statements = [
		`WITH numbered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS nth FROM client_notes WHERE client_id = ${client}),
		 moved(nth, written, changed) AS (VALUES ${values(dated)})
		 UPDATE client_notes SET created_at = moved.written, changed_at = moved.changed FROM numbered JOIN moved ON moved.nth = numbered.nth WHERE client_notes.id = numbered.id`,
		`WITH numbered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS nth FROM activity WHERE subject_kind = 'client' AND subject_id = ${client} AND action = 'note_added'),
		 moved(nth, at) AS (VALUES ${values(notes.map(({ writtenAt }, index) => `(${index + 1}, ${sqlInstant(writtenAt)})`))})
		 UPDATE activity SET created_at = moved.at FROM numbered JOIN moved ON moved.nth = numbered.nth WHERE activity.id = numbered.id`
	];
	if (corrected.length > 0) {
		statements.push(
			`WITH numbered AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS nth FROM activity WHERE subject_kind = 'client' AND subject_id = ${client} AND action = 'note_changed'),
			 moved(nth, at) AS (VALUES ${values(corrected.map((at, index) => `(${index + 1}, ${sqlInstant(at)})`))})
			 UPDATE activity SET created_at = moved.at FROM numbered JOIN moved ON moved.nth = numbered.nth WHERE activity.id = numbered.id`
		);
	}
	execSQL(statements.join(';\n'));
}

/**
 * Starts work on a Client the way an approved Engagement Request does, but
 * without spending a Credit: the Engagement, and the approved request that
 * made it, each dated `startedAt`. The request was asked by `requestedBy` and
 * decided by `decidedBy`, both Staff ids. Returns the Engagement id.
 */
export function seedWorkStarted(work: {
	practiceId: string;
	clientId: string;
	kind: 'birth' | 'postpartum';
	status: 'intake' | 'active';
	requestedBy: string;
	decidedBy: string;
	startedAt: ThenInPracticeZone;
}): string {
	const engagementId = randomUUID();
	const moment = sqlInstant(work.startedAt);
	execSQL(
		`INSERT INTO engagements (id, client_id, practice_id, status, kind, created_at)
		   VALUES (${sqlLiteral(engagementId)}, ${sqlLiteral(work.clientId)}, ${sqlLiteral(work.practiceId)}, ${sqlLiteral(work.status)}, ${sqlLiteral(work.kind)}, ${moment});
		 INSERT INTO engagement_requests (practice_id, client_id, kind, state, requested_by, requested_at, decided_by, decided_at, engagement_id)
		   VALUES (${sqlLiteral(work.practiceId)}, ${sqlLiteral(work.clientId)}, ${sqlLiteral(work.kind)}, 'approved', ${sqlLiteral(work.requestedBy)}, ${moment} - interval '3 hours', ${sqlLiteral(work.decidedBy)}, ${moment}, ${sqlLiteral(engagementId)})`
	);
	return engagementId;
}

/**
 * Moves a completed Engagement's end, and the birth outcome recorded just
 * before it, back to the day it ended, in the activity ledger that search
 * reads it from, and ends its Doulas' attachments then. The one-way trigger
 * that refuses to touch an ended attachment is off for that one statement.
 */
export function backdateEngagementEnd(engagementId: string, endedAt: ThenInPracticeZone): void {
	execSQL(
		`UPDATE activity SET created_at = ${sqlInstant(endedAt)} - CASE action WHEN 'engagement_completed' THEN interval '0' ELSE interval '2 minutes' END
		 WHERE subject_kind = 'engagement' AND subject_id = ${sqlLiteral(engagementId)} AND action IN ('engagement_completed', 'birth_outcome_recorded');
		 ALTER TABLE engagement_attachments DISABLE TRIGGER engagement_attachments_one_way;
		 UPDATE engagement_attachments SET ended_at = ${sqlInstant(endedAt)} WHERE engagement_id = ${sqlLiteral(engagementId)} AND ended_at IS NOT NULL;
		 ALTER TABLE engagement_attachments ENABLE TRIGGER engagement_attachments_one_way`
	);
}

/**
 * Moves the Doula's attachment to an Engagement, and the Activity row that
 * says she was put on it, back to the moment she was.
 */
export function backdateDoulaAttached(engagementId: string, attachedAt: ThenInPracticeZone): void {
	const engagement = sqlLiteral(engagementId);
	const moment = sqlInstant(attachedAt);
	execSQL(
		`UPDATE engagement_attachments SET attached_at = ${moment} WHERE engagement_id = ${engagement};
		 UPDATE activity SET created_at = ${moment} WHERE subject_kind = 'engagement' AND subject_id = ${engagement} AND action = 'doula_attached'`
	);
}

/**
 * Moves each request's ask, and its decision when it has one, to a day
 * before today.
 */
export function backdateEngagementRequests(
	moves: readonly { requestId: string; requestedAt: ThenInPracticeZone; decidedAt?: ThenInPracticeZone }[]
): void {
	if (moves.length === 0) return;
	execSQL(
		moves
			.map(
				({ requestId, requestedAt, decidedAt }) =>
					`UPDATE engagement_requests SET requested_at = ${sqlInstant(requestedAt)}${decidedAt ? `, decided_at = ${sqlInstant(decidedAt)}` : ''} WHERE id = ${sqlLiteral(requestId)}`
			)
			.join(';\n')
	);
}

/**
 * Says how the last invitation mail to each Client's address ended, as the
 * outbox would once the mail service answered: bounced, or the like. The
 * seed cannot reach the mail service, so it writes the outcome.
 */
export function setPortalInviteDelivery(clientIds: readonly string[], status: 'sent' | 'bounced'): void {
	if (clientIds.length === 0) return;
	const ids = clientIds.map((id) => `${sqlLiteral(id)}::uuid`).join(', ');
	execSQL(
		`UPDATE portal_invite_outbox SET status = ${sqlLiteral(status)}::portal_invite_outbox_status, sent_at = COALESCE(sent_at, sim.now())
		 WHERE client_portal_user_id IN (SELECT id FROM client_portal_users WHERE client_id IN (${ids}))`
	);
}

/**
 * Suppresses an address, as the mail service's bounce report does (ADR-0029),
 * so the Practice's invitations to it are refused until Staff clear it.
 */
export function suppressEmail(address: string): void {
	execSQL(
		`INSERT INTO email_suppressions (address, cause, mailgun_event_id) VALUES (${sqlLiteral(address.toLowerCase())}, 'bounce', 'demo-seed-bounce')`
	);
}

/**
 * Erases a Client's record the way EraseHandler does, minus the second factor
 * that route asks of the Owner: the identifying columns emptied, her data key
 * destroyed, and the one plaintext "erased" activity row that outlives it. It
 * queues no Stripe or Identity Platform act, so the Client must hold neither.
 */
export function eraseClientRecord(practiceId: string, clientId: string, erasedByStaffId: string, erasedAt: ThenInPracticeZone): void {
	const client = sqlLiteral(clientId);
	const staff = sqlLiteral(erasedByStaffId);
	const moment = sqlInstant(erasedAt);
	execSQL(
		`SELECT redact_client_record(${client}::uuid, ${moment}, 'staff', ${staff}::uuid);
		 DELETE FROM client_data_keys WHERE client_id = ${client}::uuid;
		 INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, created_at)
		   VALUES (${sqlLiteral(practiceId)}, 'client', ${client}::uuid, 'erased',
		     '{"contracts":0,"contractsVoided":0,"offers":0,"portalAccount":false,"paymentNotes":0,"paymentReversalReasons":0,"absorbedRecords":0,"idempotencyKeys":0}'::jsonb,
		     'staff', ${staff}::uuid, ${moment})`
	);
}

/**
 * Seeds a Practice that signed up the month before the last closed one
 * and bought 4 Credits in the last closed one, both in New York time,
 * the read ops's monthly Credits page shows (#2476). Returns that month
 * as YYYY-MM.
 */
export function seedMonthlyCreditsPractice(name: string, isForTesting = false): string {
	const practiceId = sqlLiteral(randomUUID());
	const month = `date_trunc('month', sim.now() AT TIME ZONE 'America/New_York') - interval '1 month'`;
	execSQL(
		`INSERT INTO practices (id, name, timezone, for_testing, created_at)
		 VALUES (${practiceId}, ${sqlLiteral(name)}, 'America/New_York', ${isForTesting}, (${month} - interval '1 month' + interval '12 hours') AT TIME ZONE 'America/New_York');
		 INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_payment_intent_id, created_at)
		 VALUES (${practiceId}, 'purchase', 4, 2000, 0, ${sqlLiteral(`pi_e2e_monthly_${randomUUID()}`)}, (${month} + interval '10 days 12 hours') AT TIME ZONE 'America/New_York');`
	);
	return querySQLValue(`SELECT to_char(${month}, 'YYYY-MM')`);
}

/**
 * Seeds a Practice that signed up three years ago, holds 3 Credits, and
 * whose one Owner was last active three years ago: a row on ops's
 * dormant-Practices list (#2477). Returns the Practice's id.
 */
export function seedDormantPractice(name: string): string {
	const practiceId = randomUUID();
	const staffId = randomUUID();
	const longAgo = `sim.now() - interval '3 years'`;
	execSQL(
		`INSERT INTO practices (id, name, timezone, created_at) VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(name)}, 'America/New_York', ${longAgo});
		 INSERT INTO staff (id, identity_uid, first_name, last_name, email, work_state, last_active_at)
		 VALUES (${sqlLiteral(staffId)}, ${sqlLiteral(`dormant-owner-${staffId}`)}, 'Dormant', 'Owner', ${sqlLiteral(`owner-${staffId}@doula-cloud.invalid`)}, 'NY', ${longAgo});
		 INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
		 VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(staffId)}, ARRAY['owner']::practice_role[], 'employee');
		 INSERT INTO credit_ledger (practice_id, origin, quantity, created_at) VALUES (${sqlLiteral(practiceId)}, 'signup_bonus', 3, ${longAgo});`
	);
	return practiceId;
}

/**
 * Gives a Practice its founding grant the way ops does (#2482): an
 * operator's act, then ops_record_founding_grant sizing it from the
 * roster, then the Practice's Activity row under the operator. ops is the
 * one way in, and it takes an operator signed in with a second factor, so
 * the demo seed (scripts/demo-practice.ts) writes the act as the superuser
 * instead.
 */
export function seedFoundingGrant(practiceId: string, operatorName: string): void {
	const practice = sqlLiteral(practiceId);
	execSQL(
		`DO $$
		 DECLARE
		     v_operator uuid;
		     v_act uuid;
		     v_staff integer;
		     v_credits integer;
		 BEGIN
		     INSERT INTO operators (identity_uid, name, email)
		     VALUES ('seed-operator-' || gen_random_uuid(), ${sqlLiteral(operatorName)}, 'seed-operator@doula-cloud.invalid')
		     RETURNING id INTO v_operator;
		     SELECT staff_count, credits INTO v_staff, v_credits FROM ops_founding_grant_practice(${practice});
		     INSERT INTO operator_acts (operator_id, action, subject_kind, subject_id, details)
		     VALUES (v_operator, 'founding_grant', 'practice', ${practice},
		             jsonb_build_object('staffCount', v_staff, 'credits', v_credits, 'requestKey', 'seed'))
		     RETURNING id INTO v_act;
		     IF ops_record_founding_grant(${practice}, v_act, v_credits, now()) IS NULL THEN
		         RAISE EXCEPTION 'practice % was not given a founding grant', ${practice};
		     END IF;
		     PERFORM record_operator_activity(${practice}, 'practice', ${practice}, 'founding_grant_issued',
		         jsonb_build_object('staffCount', v_staff, 'credits', v_credits), v_act, now());
		 END
		 $$`
	);
}

/**
 * How many Practices in the stack's database carry `name`. Read as the
 * superuser, so row-level security hides none of them: the demo seed
 * (scripts/demo-practice.ts) asks it when the Auth emulator holds no
 * account for the Practice, to tell an empty stack from one whose
 * emulator was wiped under rows that outlived it (#2010).
 */
export function countPracticesNamed(name: string): number {
	return Number(querySQLValue(`SELECT count(*) FROM practices WHERE name = ${sqlLiteral(name)}`));
}

/**
 * Clears every rate-limit counter the BFF is holding (#1138), so a
 * repeated batch can keep spending budgets a person never would.
 *
 * All of them, not one endpoint's: a repeated batch reaches more than one
 * ceiling, so clearing an endpoint at a time only moves the wall rather
 * than removing it. retryPastRateLimit (rateLimit.ts) is the one place
 * that argument is written out, along with which budgets this suite spends
 * and why the recovery is reactive; this function is only its hands.
 * `rate_limit_buckets` holds nothing but counters
 * (`api/internal/ratelimit`), so emptying it leaves the stack in the state
 * it was in before it had served any traffic.
 *
 * **This is not a switch anything can turn on.** It is a DELETE issued by
 * psql inside the e2e stack's own compose database, the same seam
 * seedEngagement and seedPracticeRate already write rows through. There
 * is no environment variable, no header and no product code path, so
 * there is nothing here that could be enabled against a deployed BFF --
 * the mechanism *is* holding the database. The limiter itself is
 * untouched and still refuses a genuine burst;
 * `TestSignupRefusesAGenuineBurst` (api/internal/staffauth) asserts that
 * refusal at the mounted route so this escape hatch cannot quietly become
 * a disabled limiter. 00060 grants app_runtime only SELECT, INSERT and
 * UPDATE on this table, so the role the BFF connects as could not run
 * this statement even if some future handler tried to: clearing a counter
 * is the table owner's to do, and in a deploy that is not the BFF.
 *
 * Two workers clearing at once is harmless -- clearing only ever raises
 * what is allowed -- and no e2e spec asserts a 429 on any endpoint, so
 * there is no assertion for a clear to race.
 */
export function resetRateLimits() {
	execSQL('DELETE FROM rate_limit_buckets');
}

/**
 * Seeds a practice_rates row directly (#966/#967): PostContractHandler
 * refuses to create a Contract at all when the Practice has no rate set
 * for the Engagement's kind, so every e2e spec that creates a Contract
 * through the API needs one seeded first, the same way seedEngagement
 * bypasses the API for its own row.
 */
export function seedPracticeRate(practiceId: string, kind = 'birth', amountCents = 15_000): void {
	execSQL(
		`INSERT INTO practice_rates (practice_id, kind, amount_cents) VALUES (${sqlLiteral(practiceId)}, ${sqlLiteral(kind)}, ${amountCents})`
	);
}

// Seeds a Message whose attachment metadata points at an object never
// Put to the store -- #305's not-found handling only differs from a
// genuine storage failure once the DB row and the store disagree, which
// the real upload path (Put then the row write) never leaves behind on
// its own. Direct SQL, like seedEngagement, is what makes that
// disagreement reachable at all.
export function seedMessageWithMissingAttachment(engagementId: string, staffId: string, filename: string): string {
	const messageId = randomUUID();
	const objectPath = `messages/${engagementId}/${messageId}`;
	execSQL(
		`INSERT INTO messages (id, engagement_id, sender_type, sender_id, attachment_object_path, attachment_content_type, attachment_byte_size, attachment_filename) VALUES (${sqlLiteral(messageId)}, ${sqlLiteral(engagementId)}, 'staff', ${sqlLiteral(staffId)}, ${sqlLiteral(objectPath)}, 'image/png', 1, ${sqlLiteral(filename)})`
	);
	return messageId;
}

// Seeds a *pending* Engagement Request directly, the same way
// seedEngagement seeds an Engagement directly: the real
// POST .../engagement-requests endpoint collapses into an immediate
// approval whenever the requester already holds approval authority
// (RequestHandler, ADR-0017) -- which the Owner/Admin session every e2e
// spec signs in as always does -- so driving that endpoint can never
// leave a Request sitting in 'pending'. requestedBy is the requesting
// Staff member's id (not a session header), matching engagement_requests'
// own requested_by column.
export function seedEngagementRequest(
	clientId: string,
	practiceId: string,
	requestedBy: string,
	kind = 'birth'
): string {
	const requestId = randomUUID();
	execSQL(
		`INSERT INTO engagement_requests (id, practice_id, client_id, kind, requested_by) VALUES (${sqlLiteral(requestId)}, ${sqlLiteral(practiceId)}, ${sqlLiteral(clientId)}, ${sqlLiteral(kind)}, ${sqlLiteral(requestedBy)})`
	);
	return requestId;
}

// A waiting Consultation Request (#3177). The runtime role has no INSERT
// on the table -- a request arrives through the public receive door -- so
// the seed writes it as the database owner, with a digest of its own.
// `daysAgo` backdates its arrival, for a request near its 90-day deletion.
export function seedConsultationRequest(
	practiceId: string,
	fields: { name: string; email: string; phone?: string; message?: string; daysAgo?: number }
): string {
	const requestId = randomUUID();
	const digest = createHash('sha256').update(requestId).digest('hex');
	const nullable = (value: string | undefined) => (value === undefined ? 'NULL' : sqlLiteral(value));
	const receivedAt = `now() - interval '${Math.trunc(fields.daysAgo ?? 0)} days'`;
	execSQL(
		`INSERT INTO consultation_requests (id, practice_id, name, email, phone, message, dedupe_digest, received_at) VALUES (${sqlLiteral(requestId)}, ${sqlLiteral(practiceId)}, ${sqlLiteral(fields.name)}, ${sqlLiteral(fields.email)}, ${nullable(fields.phone)}, ${nullable(fields.message)}, ${sqlLiteral(digest)}, ${receivedAt})`
	);
	return requestId;
}

// `-t -A` (tuples-only, unaligned) is what keeps psql's output to just
// the value, with no header or border for a caller to strip.
function querySQLValue(sql: string): string {
	return psqlSync(['-t', '-A', '-c', sql], 'pipe').trim();
}

export function practiceSignupSource(practiceId: string): string {
	return querySQLValue(
		`SELECT utm_source, utm_medium, utm_campaign, utm_content FROM practices WHERE id = ${sqlLiteral(practiceId)}`
	);
}

// The accept link staffinvite's Compose writes into the invitation mail
// (api/internal/staffinvite/outbox.go): the token is the whole
// fragment, and the body is plain text -- ADR-0030 rules out any tracking
// wrapper, so the link in the mail is the link that was sent.
const ACCEPT_INVITE_LINK = /\/accept-invite#token=(\S+)/g;

// Reads one invitation's token out of the sandbox mailbox
// (e2e/mailbox.ts), the second place it lives once the outbox row has
// been drained.
//
// A mailbox is keyed on the address, and an address can hold more than
// one live invitation -- mfa-required.e2e.ts invites one identity to two
// Practices -- so "the newest link in this inbox" is not the same
// question as "this invitation's link". digest settles it: it is
// practice_invitations.token_digest, the SHA-256 hex of the token this
// invitation was minted with (staffauth.TokenDigest), so the candidate
// whose own digest matches is the right one and no other candidate can
// be mistaken for it.
//
// Spends outboxMail.ts's shared `readMailbox` (#1254) rather than a
// second hand-rolled read over global `fetch`: the only thing that kept
// this reader separate was needing an `APIRequestContext`, which every
// caller below already holds and threads down to here.
async function readInviteTokenFromMailbox(
	request: APIRequestContext,
	address: string,
	digest: string
): Promise<string> {
	const messages = await readMailbox(request, address);
	for (const message of messages) {
		for (const [, found] of message.text.matchAll(ACCEPT_INVITE_LINK)) {
			const candidate = defined(found);
			if (createHash('sha256').update(candidate).digest('hex') === digest) {
				return candidate;
			}
		}
	}
	return '';
}

// Reads the plaintext token for invitationId (#525). InviteResponse
// deliberately never carries it (#316), so a spec that walks the accept
// flow has to read it out of the stack, and there are exactly two places
// it is ever readable: the pending staff_invite_outbox row before the
// invitation is mailed, and the mail itself afterwards.
//
// Both, not just the first (#827). The outbox row is not durable for the
// length of a spec: `process-staff-invite-outbox` claims every due
// pending row, whatever invitation it belongs to (staffinvite's
// claimQuery filters on status and next_attempt_at and nothing else), and
// mail-delivery.e2e.ts drains that outbox as the very thing it is about.
// Playwright runs spec files in parallel against one shared stack, so
// that drain lands mid-invite for whatever spec is running beside it,
// sends the mail, and clears invite_token on the now-`sent` row -- which
// left this read finding nothing, intermittently, for a reason having
// nothing to do with the spec that failed.
//
// The mailbox fallback closes that hole rather than papering over it with
// a retry, which could not help: the row is gone for good, not late.
// outbox.MailWorker sends before it marks (mailworker.go's
// claim-scan-compose-send-mark loop) and marks inside the drain's own
// transaction, so a row that went terminal *because it was drained* had
// its mail delivered first, every time.
//
// MailWorker does have two branches that go terminal with nothing sent --
// staffinvite's Compose returns ErrAlreadyDone for an Invitation already
// resolved or expired, and mail.ErrSuppressed dead-letters a blocked
// address -- but neither can be true of an Invitation a spec is in the
// middle of accepting: it is pending and unexpired by construction, and
// InviteHandler refuses a suppressed address before any row exists
// (#861). If one ever were, this throws naming both places it looked
// rather than returning an empty string a caller pastes into a URL.
//
// #1254 threaded `request` through to the shared `readMailbox` here,
// which does not reopen #1141's drain-and-read race: this function never
// drains anything itself, and the "sends before it marks" invariant two
// paragraphs up already means the mail read above is guaranteed present
// by construction rather than by timing. See docs/testing/e2e.md's
// "Confirming a flake fixed" section for the repeat-batch count that
// proves it.
export async function readStaffInviteToken(
	request: APIRequestContext,
	invitationId: string
): Promise<string> {
	const pending = querySQLValue(
		`SELECT invite_token FROM staff_invite_outbox WHERE invitation_id = ${sqlLiteral(invitationId)} AND status = 'pending'`
	);
	if (pending !== '') {
		return pending;
	}

	// psql's unaligned output separates columns with `|`, and neither an
	// address nor a hex digest can contain one.
	const invitation = querySQLValue(
		`SELECT address, token_digest FROM practice_invitations WHERE id = ${sqlLiteral(invitationId)}`
	);
	if (invitation === '') {
		throw new Error(`stack: no practice_invitations row for invitation ${invitationId}`);
	}
	const [rawAddress, rawDigest] = invitation.split('|', 2);
	const address = defined(rawAddress);
	const digest = defined(rawDigest);

	const mailed = await readInviteTokenFromMailbox(request, address, digest);
	if (mailed === '') {
		throw new Error(
			`stack: no invite token for invitation ${invitationId}: no pending staff_invite_outbox row, and no accept link matching its token digest in ${address}'s sandbox mailbox`
		);
	}
	return mailed;
}

// A run's own interval literal, e.g. "1 day" or "90 minutes" -- the shape
// Postgres's interval input accepts. Guarded the same way roleName is in
// api/internal/simclock: every caller here passes a value it built itself
// from a number and a fixed unit (see simulation/clock.ts), never
// anything read off a request, but rejecting anything else keeps that
// true by construction rather than by convention.
const intervalLiteral = /^\d+ (seconds|minutes|hours|days)$/;

// Advances sim.offset_row.delta by amount (#762, #778) -- the one write
// every simulation jump makes. Additive, so two jumps compose: advancing
// "1 day" twice is the same as advancing "2 days" once.
export function advanceOffset(amount: string) {
	if (!intervalLiteral.test(amount)) {
		throw new Error(`stack: invalid interval literal ${JSON.stringify(amount)}`);
	}
	execSQL(`UPDATE sim.offset_row SET delta = delta + interval ${sqlLiteral(amount)}`);
}

// Reads the database's current simulated time, i.e. what sim.now() itself
// would return right now -- the harness's own read of the clock it moves,
// never derived by re-summing the amounts passed to advanceOffset.
export function readSimulatedNow(): string {
	return querySQLValue('SELECT sim.now()');
}

// The simulated date in UTC, days after today, as YYYY-MM-DD: the form a
// legal version's date takes, which starts at midnight UTC (#1833).
export function simulatedDateAfter(days: number): string {
	if (!Number.isSafeInteger(days) || days < 0) {
		throw new Error(`stack: invalid day count ${days}`);
	}
	return querySQLValue(`SELECT to_char((sim.now() AT TIME ZONE 'UTC')::date + ${days}, 'YYYY-MM-DD')`);
}

// The simulated date in a Practice's own timezone, days after today, as
// YYYY-MM-DD: the day the BFF judges a date against (ADR-0036). After 19:00
// Eastern the UTC date is already tomorrow, so a seed date the BFF refuses
// in the future takes this one, never simulatedDateAfter (#3145).
export function simulatedPracticeDateAfter(days: number, zone = 'America/New_York'): string {
	if (!Number.isSafeInteger(days) || days < 0) {
		throw new Error(`stack: invalid day count ${days}`);
	}
	return querySQLValue(`SELECT to_char((sim.now() AT TIME ZONE ${sqlLiteral(zone)})::date + ${days}, 'YYYY-MM-DD')`);
}

// stopStack tears the stack down. keepVolume leaves the Postgres volume,
// the fake GCS bucket and every host-process pidfile's target already
// dead -- the shape a resumed run needs (#763): the world (rows,
// sim.offset_row, Stripe's test clocks, which live at Stripe) survives,
// and only the host processes, which hold no state of their own, are
// killed and restarted by a later startStack. quiet keeps compose's own
// output off the console: dev:full stops the stack before it starts one
// (#2010). A start still under way is left to end first: Playwright runs its
// global teardown beside a global setup that Ctrl-C interrupted.
interface StopOptions {
	keepVolume?: boolean;
	quiet?: boolean;
}

export async function stopStack(options: StopOptions = {}): Promise<void> {
	try {
		await starting;
	} catch {
		// startStack's caller has this error.
	}
	await tearDown(options);
}

async function tearDown({ keepVolume = false, quiet = false }: StopOptions) {
	stopHeartbeat();
	const step = stepsWithin(LIMITS.stopMs, stopHelp);
	await step("stopping the stack's processes", (watch) =>
		Promise.all([OPS_PIDFILE, API_PIDFILE, MAILBOX_PIDFILE, EMULATOR_PIDFILE].map((pidfile) => stopProcess(watch, pidfile)))
	);
	for (const built of [OPS_BINARY_PATH, API_BINARY_PATH, DATABASE_TOOLS_PATH]) {
		rmSync(built, { force: true, recursive: true });
	}
	await step('taking the containers down', async (watch) => {
		if (!(await isAnythingLeft(watch, { keepVolume }))) return;
		await mustRun(watch, [...COMPOSE, 'down', ...(keepVolume ? [] : ['-v'])], { env: COMPOSE_ENV, isEchoed: !quiet });
	});
}

// Whether compose has anything to take down. An engine that cannot say
// counts as yes, so `compose down` still runs and reports it.
async function isAnythingLeft(watch: StepWatch, { keepVolume }: StopOptions): Promise<boolean> {
	const lists = [['ps', '-aq'], ['network', 'ls', '-q'], ...(keepVolume ? [] : [['volume', 'ls', '-q']])];
	const found = await Promise.all(
		lists.map((list) =>
			runCommand(watch, [CONTAINER_ENGINE, ...list, '--filter', `label=com.docker.compose.project=${COMPOSE_PROJECT}`])
		)
	);
	return found.some(({ code, output }) => code !== 0 || output.trim() !== '');
}

// The operator tenant (ADR-0062) and the one operator login dev:full
// seeds in it. The emulator makes a tenant with a chosen id when it is
// first written to by that id, so the id is fixed here rather than read
// back from a create.
export const OPS_TENANT_ID = 'operators-local';
export const SEEDED_OPERATOR = {
	email: 'operator@doula-cloud.invalid',
	password: 'operator-local-password',
	name: 'Local Operator',
	// The emulator has no TOTP, so the seeded login carries its phone factor: sign-in sends a code the emulator lists, and doula-ops counts that factor only while the emulator host variable is set.
	phoneNumber: '+15555550100'
} as const;

const EMULATOR_ADMIN = { 'content-type': 'application/json', Authorization: 'Bearer owner' };

// mfaConfig is MANDATORY with the emulator's one factor, phone: the
// emulator has no TOTP, and refuses phone enrollment in a tenant whose
// mfaConfig does not name PHONE_SMS. MANDATORY does not refuse an
// unenrolled sign-in here; doula-ops does.
async function seedOperatorTenant({ signal }: StepWatch): Promise<string> {
	const base = `http://${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}/identitytoolkit.googleapis.com`;
	const tenant = await fetch(
		`${base}/v2/projects/doula-cloud/tenants/${OPS_TENANT_ID}?updateMask=displayName,allowPasswordSignup,mfaConfig`,
		{
			method: 'PATCH',
			signal,
			headers: EMULATOR_ADMIN,
			body: JSON.stringify({
				displayName: 'operators',
				allowPasswordSignup: true,
				mfaConfig: { state: 'MANDATORY', enabledProviders: ['PHONE_SMS'] }
			})
		}
	);
	if (!tenant.ok) throw new Error(`stack: operator tenant: ${tenant.status} ${await tenant.text()}`);

	const login = await fetch(`${base}/v1/projects/doula-cloud/tenants/${OPS_TENANT_ID}/accounts`, {
		method: 'POST',
		signal,
		headers: EMULATOR_ADMIN,
		body: JSON.stringify({
			email: SEEDED_OPERATOR.email,
			password: SEEDED_OPERATOR.password,
			displayName: SEEDED_OPERATOR.name,
			emailVerified: true,
			mfaInfo: [{ phoneInfo: SEEDED_OPERATOR.phoneNumber, displayName: 'Emulator phone' }]
		})
	});
	const refusal = login.ok ? '' : await login.text();
	if (!login.ok && !refusal.includes('EMAIL_EXISTS')) {
		throw new Error(`stack: operator login: ${login.status}`);
	}
	const lookup = await fetch(`${base}/v1/projects/doula-cloud/tenants/${OPS_TENANT_ID}/accounts:lookup`, {
		method: 'POST',
		signal,
		headers: EMULATOR_ADMIN,
		body: JSON.stringify({ email: [SEEDED_OPERATOR.email] })
	});
	if (!lookup.ok) throw new Error(`stack: operator lookup: ${lookup.status}`);
	const { users } = await readJson<{ users: { localId: string }[] }>(lookup);
	return defined(users[0]).localId;
}

/**
 * Puts a login on doula-ops's operators list (#2610). doula-ops inserts no
 * operator itself, so a spec that signs a made-up login in lists it first,
 * the way the founder runs the INSERT in docs/infrastructure.md.
 */
export function seedOperatorRow(identityUid: string, name: string, email: string) {
	execSQL(operatorRowSQL(identityUid, name, email));
}

function operatorRowSQL(identityUid: string, name: string, email: string): string {
	return `INSERT INTO operators (identity_uid, name, email) VALUES (${sqlLiteral(identityUid)}, ${sqlLiteral(name)}, ${sqlLiteral(email)}) ON CONFLICT (identity_uid) DO NOTHING`;
}

function startEmulator(watch: StepWatch) {
	// firebase.json sets emulators.auth.host to 0.0.0.0 rather than the
	// Firebase CLI's 127.0.0.1 default. That used to matter for a second
	// reason beyond "any host process can reach it" -- the old `api`
	// container needed a route to a host-bound service, which a
	// loopback-only bind doesn't give a container (this was the actual
	// cause of a "401 invalid token" e2e failure that persisted across
	// both Podman and Docker in CI; see git log for this file). Now that
	// the BFF is a host process too (startAPI below), that reason is
	// gone, but the 0.0.0.0 bind is harmless to leave as-is.

	const configPath = emulatorConfigPath();
	return startHostProcess(watch, {
		pidfile: EMULATOR_PIDFILE,
		command: [
			'bunx', '--bun', 'firebase-tools', 'emulators:start', '--only', 'auth', '--project', 'doula-cloud',
			...(configPath ? ['--config', configPath] : [])
		],
		host: E2E_EMULATOR_HOST,
		port: E2E_EMULATOR_PORT,
		cwd: APP_DIR,
		logPath: `${EMULATOR_PIDFILE}.log`
	});
}

// Stops the BFF and starts the binary startAPI built again, with
// extraEnvironment on top of its usual environment: the shape of a
// deploy, for a spec that needs the BFF to start knowing something it did
// not know before (#1833's legal history, stackswitch.LegalVar). Every
// other spec on the stack would see its requests refused while the BFF
// is down, so this runs only in the clock project, alone. A later call
// with {} puts the usual BFF back.
export async function restartAPI(appOrigin: string, extraEnvironment: Record<string, string>) {
	requireClockProject('Restarting the BFF');
	await stackStep('restarting the API', (watch) => startAPI(watch, appOrigin, extraEnvironment));
}

// Runs the BFF as a host process -- `go build` up front (rather than
// `go run`) gives it a stable binary path and a
// direct child PID to track, so teardown (stopStack) can kill it cleanly
// the same way it kills the emulator, instead of having to guess at a
// `go run`-spawned child's PID.
//
// Env mirrors what compose.e2e.yaml's old `api` service set, with
// loopback addresses in place of compose service names/host-gateway
// hostnames (a host process reaches Postgres, the emulator, and its own
// listener over 127.0.0.1 directly -- no container-to-host routing to
// work around). STORAGE_EMULATOR_HOST points at the compose `gcs`
// service: setting it at all is what makes the GCS SDK skip Application
// Default Credentials discovery at startup (which otherwise blocks on a
// real metadata-server probe with no route to succeed here, delaying
// main()'s listener past the point Playwright starts hitting it), and
// pointing it somewhere real is what makes the object store *work*. It
// used to be `storage-emulator-disabled.invalid:1` on the grounds that no
// e2e test touches the attachment endpoints (#60) -- but Contract signing
// puts the signed PDF in the store before it writes the status
// (api/internal/contracts/sign.go), so an unreachable store made every
// signing step, automated or hand-walked, a 500 (#234).
// VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY are a throwaway
// keypair (generated once via webpush.GenerateVAPIDKeys(), not a real
// secret) purely so push.NewVAPIDPusher constructs cleanly at startup --
// no e2e test registers a real push_subscriptions row through the UI
// (per #61, PushManager.subscribe() doesn't work headless), so
// Pusher.Send is never actually reached, but this keeps main() from ever
// depending on real VAPID keys existing to boot.
function startAPI(watch: StepWatch, appOrigin: string, extraEnvironment: Record<string, string>) {
	return startHostProcess(watch, {
		pidfile: API_PIDFILE,
		command: [API_BINARY_PATH],
		host: E2E_API_HOST,
		port: E2E_API_PORT,
		env: {
			...process.env,
			DATABASE_URL: `postgres://app_e2e:app_e2e@${DB_HOST}:${DB_PORT}/app?sslmode=disable`,
			FIREBASE_AUTH_EMULATOR_HOST: `${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}`,
			GCP_PROJECT_ID: 'doula-cloud',
			STORAGE_EMULATOR_HOST: `${GCS_HOST}:${GCS_PORT}`,
			GCS_ATTACHMENTS_BUCKET: GCS_BUCKET,
			VAPID_PUBLIC_KEY: 'BEOwHFGQTdwLqgkxPeDzvHQAHjqFkfxMVdO8ONFexrHrD4_43Jvr_XPB5LUA6AAdvnGK1sHeo7WYPwCAOfRI9Ow',
			VAPID_PRIVATE_KEY: 'Vb9fJN9OddK_iRPHqg4We5I2KIcppbZS9_-aoAELXI4',
			VAPID_SUBSCRIBER: 'mailto:e2e@doula-cloud.invalid',
			EXPECTED_ORIGINS: process.env.EXTRA_EXPECTED_ORIGINS ? `${appOrigin},${process.env.EXTRA_EXPECTED_ORIGINS}` : appOrigin,
			// Every Stripe redirect target is built off this (Checkout's
			// success/cancel URLs, the Connect Account Link's
			// return/refresh URLs -- api/internal/billing and
			// api/internal/payments), so it has to be the origin the
			// browser walking this stack is actually on, not a fixed
			// value. Same string as EXPECTED_ORIGINS by default; a
			// tunneled walk (see docs/environment.md) overrides it via
			// app/.env.local, which bun loads before this file runs.
			APP_BASE_URL: process.env.APP_BASE_URL ?? appOrigin,
			OPS_BASE_URL: OPS_DEV_SERVER_ORIGIN,
			MAILGUN_API_BASE: MAILBOX_URL,
			MAILGUN_API_KEY: 'e2e-mailgun-key',
			MAILGUN_DOMAIN: MAILGUN_SIM_DOMAIN,
			MAILGUN_WEBHOOK_SIGNING_KEY,
			NOTIFICATION_WORKER_SECRET,
			// #1833: the BFF's clock is real time plus sim.offset_row's
			// delta, so a jump moves clock.Now(ctx) the way it moves the
			// database's now(). api/internal/stackswitch refuses to start
			// with this set unless FIREBASE_AUTH_EMULATOR_HOST is set and
			// the database carries the sim schema; Cloud Run has neither.
			E2E_CLOCK_FOLLOWS_SIM_OFFSET: '1',
			// #1858: every request the suite makes arrives from 127.0.0.1,
			// so one pass spends more than one caller's hour of signups.
			// This multiplies every per-address cap (ratelimit.IPRule) by
			// ten and no other dimension's; rateLimit.ts has the counts it
			// is sized from. Same gate as the switch above.
			E2E_ADDRESS_RATE_LIMIT_SCALE: '10',
			// #3477: the API wires the clearinghouse Fake with no STEDI_API_KEY;
			// this mounts the seam clearinghouse.ts scripts it through, behind
			// the same gate as the switches above.
			E2E_CLEARINGHOUSE_SEAM: '1',
			STEDI_WEBHOOK_SECRET: CLEARINGHOUSE_WEBHOOK_SECRET,
			// #4663: an account stripeAccount.ts made up reads as connected with
			// no call to Stripe, behind the same gate.
			E2E_CONNECTED_ACCOUNTS: '1',
			STRIPE_ACCOUNT_WEBHOOK_SECRET: ACCOUNT_WEBHOOK_SECRET,
			PORT: String(E2E_API_PORT),
			...extraEnvironment
		}
	});
}

// The version doula-ops's history holds beyond the shipped one: material,
// and far enough off that the 30 days of notice always hold.
export const OPS_LEGAL_VERSION = {
	document: 'privacy',
	effective: '2030-06-01',
	material: true,
	change: 'Names a new processor of your data.'
};

// doula-ops (api/cmd/ops, ADR-0062), built and run as a host process the
// way startAPI runs the BFF, on its own port and as its own login.
function startOps(watch: StepWatch) {
	return startHostProcess(watch, {
		pidfile: OPS_PIDFILE,
		command: [OPS_BINARY_PATH],
		host: E2E_OPS_HOST,
		port: E2E_OPS_PORT,
		env: {
			...process.env,
			DATABASE_URL: `postgres://ops_e2e:ops_e2e@${DB_HOST}:${DB_PORT}/app?sslmode=disable`,
			FIREBASE_AUTH_EMULATOR_HOST: `${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}`,
			GCP_PROJECT_ID: 'doula-cloud',
			OPS_TENANT_ID,
			EXPECTED_ORIGINS: `${OPS_DEV_SERVER_ORIGIN},${OPS_PREVIEW_SERVER_ORIGIN}`,
			// Session limits follow a simulated jump, as doula-api's do.
			E2E_CLOCK_FOLLOWS_SIM_OFFSET: '1',
			// A material version ops's walk publishes (#2486). doula-api's
			// history does not hold it, so the walk deletes what it queued.
			E2E_LEGAL_VERSIONS: JSON.stringify([OPS_LEGAL_VERSION]),
			NOTIFICATION_WORKER_SECRET,
			PORT: String(E2E_OPS_PORT)
		}
	});
}

// Stops whatever process the given pidfile points at (if any), and what it
// started, and removes the pidfile. Used both to clear a stale pidfile
// before starting a fresh process and to stop a process this module started.
async function stopProcess(watch: StepWatch, pidfile: string) {
	if (!existsSync(pidfile)) return;
	const pid = Number(readFileSync(pidfile, 'utf8'));
	if (pid > 0) await endGroup(watch, pid);
	rmSync(pidfile, { force: true });
}
