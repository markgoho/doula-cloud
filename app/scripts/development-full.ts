// `bun run dev:full` -- brings up the local stack (Firebase Auth
// emulator + the podman-compose Postgres/API stack, with doula-ops on its
// own port beside the BFF, see e2e/stack.ts) and then runs the SvelteKit
// dev server against it. Tears the stack
// down again on Ctrl-C, if the dev server exits on its own, or if any part
// of the start fails (#4126).
//
// It starts from a clean stack each time (#2010): a dev:full that was
// killed without its teardown leaves the database volume behind, while
// the Auth emulator keeps nothing between starts, so the old rows would
// outlive every account that signs in to them. stopStack first removes
// what such a run left, and it costs nothing when there is nothing left.
// Reset rather than repair: the Staff rows carry the emulator UIDs the
// first run minted, so a repair would have to re-create each account
// under its old UID; a clean stack needs only the seed that already runs.
//
// Between the stack and the dev server it seeds the local demo Practice
// (#1994, demo-practice.ts), so a person can sign in from /login at once;
// SEED_DEMO=0 skips it. Only dev:full seeds it: the e2e suite starts its
// stack from global-setup.ts, which never reaches this file.
//
// While the dev server runs, the outboxes are drained on a timer (#2010),
// the local stand-in for Cloud Scheduler's process-outbox-drain job: the
// same route, POST /api/internal/outboxes/drain, which runs every
// registered outbox. So mail a person causes in the browser -- a magic
// link, an Invitation, a reset -- reaches the sandbox mailbox.
import { request } from '@playwright/test';
import { routeRequest as opsRouteRequest } from '../../ops/src/lib/bffRoute';
import { bffUrl } from '../e2e/bffUrl';
import {
	MAILBOX_URL,
	OPS_TENANT_ID,
	REQUEST_LIMIT_MS,
	SEEDED_OPERATOR,
	stackStep,
	startCleanStack,
	STOP_SIGNALS,
	stopStack,
	WORKER_SECRET
} from '../e2e/stack';
import { doesPortAnswer, StackStepError, untilReady } from '../e2e/stackStep';
import {
	E2E_EMULATOR_HOST,
	E2E_EMULATOR_PORT,
	DEV_SERVER_ORIGIN,
	DEV_SERVER_PORT,
	developmentServerPidfilePath,
	OPS_DEV_SERVER_ORIGIN,
	opsDevelopmentServerPidfilePath,
	OPS_URL,
	PORT_OFFSET
} from '../e2e/ports';
import { demoSummary, mintPortalLinks, seedDemoPractice } from './demo-practice';

// The dev server's pid, kept so the next dev:full can stop a dev server a
// killed run left holding the dev port (#2010): Vite would otherwise move
// to the next free port, which the BFF's EXPECTED_ORIGINS does not name.
const DEV_SERVER_PIDFILE = Bun.file(developmentServerPidfilePath(PORT_OFFSET));
const OPS_DEV_SERVER_PIDFILE = Bun.file(opsDevelopmentServerPidfilePath(PORT_OFFSET));

// Stops the dev server a killed run left, if the pid still names one: a
// pid can be given to another process once its own has ended, so a
// pidfile a clean exit left behind stops nothing.
async function stopLeftDevelopmentServer(pidfile: typeof DEV_SERVER_PIDFILE) {
	if (!(await pidfile.exists())) return;
	const pid = Number(await pidfile.text());
	await pidfile.delete();
	const command = Bun.spawnSync(['ps', '-o', 'command=', '-p', String(pid)]).stdout.toString();
	if (command.includes('vite')) process.kill(pid);
}

// Deployed, the drain runs every five minutes, as a backstop under the
// Cloud Tasks nudge that sends most mail at once. Locally there is no
// nudge, so the drain is the only thing that sends anything, and a
// person waits at /portal/login for the link: a few seconds, not five
// minutes.
const DRAIN_INTERVAL_MS = 3000;

await stopLeftDevelopmentServer(DEV_SERVER_PIDFILE);
await stopLeftDevelopmentServer(OPS_DEV_SERVER_PIDFILE);
await startCleanStack(DEV_SERVER_ORIGIN);

const servers: Bun.Subprocess[] = [];
const timers: ReturnType<typeof setInterval>[] = [];
const shutdown = new AbortController();

// The one way out from here on: whatever ends dev:full, the dev servers and
// then the stack go down before it exits. It never returns, so nothing that
// awaits it goes on to start more.
async function shutDown(exitCode: number): Promise<never> {
	if (shutdown.signal.aborted) return new Promise<never>(() => {});
	shutdown.abort();
	for (const timer of timers) clearInterval(timer);
	for (const server of servers) server.kill();
	await Promise.race([Promise.all(servers.map((server) => server.exited)), Bun.sleep(5000)]);
	for (const server of servers) server.kill('SIGKILL');
	let code = exitCode;
	try {
		await stopStack();
	} catch (error) {
		report(error);
		code = 1;
	}
	// eslint-disable-next-line unicorn/no-process-exit -- the drain and the dev servers would keep the process alive
	process.exit(code);
}

function report(error: unknown) {
	console.error(error instanceof StackStepError ? error.message : error);
}

for (const signal of STOP_SIGNALS) {
	process.on(signal, () => void shutDown(servers.length > 0 ? 0 : 1));
}

if (process.env.SEED_DEMO !== '0') {
	const context = await request.newContext({ timeout: REQUEST_LIMIT_MS });
	try {
		// Each request and statement of the seed has a limit of its own, so the
		// step has none for going quiet; on an idle machine it takes 40 seconds.
		await stackStep(
			'adding the demo Practice',
			async () => {
				const practice = await seedDemoPractice(context);
				console.log(demoSummary(practice, await mintPortalLinks(context)));
			},
			{ stallMs: Infinity, slowAfterMs: 60_000 }
		);
	} catch (error) {
		// Ctrl-C stops a database statement before this process can act on the
		// signal, so give the handler its turn before calling that a failure.
		await Bun.sleep(50);
		if (!shutdown.signal.aborted) report(error);
		await shutDown(1);
	} finally {
		await context.dispose();
	}
}
if (shutdown.signal.aborted) await shutDown(1);

// One drain at a time: a tick that comes while the last drain still runs
// is skipped, not stacked behind it. A failed drain is logged with the
// BFF's own answer (a 500 names the outbox that failed) and the timer
// keeps going, as the Scheduler job keeps its schedule.
let isDraining = false;
async function drainOutboxes() {
	if (isDraining) return;
	// eslint-disable-next-line unicorn-js/no-top-level-assignment-in-function -- the one-at-a-time guard every tick reads
	isDraining = true;
	try {
		const response = await fetch(bffUrl('POST /api/internal/outboxes/drain', {}), {
			method: 'POST',
			headers: { 'X-Internal-Secret': WORKER_SECRET }
		});
		if (!response.ok) {
			console.error(`dev:full: the outbox drain answered ${response.status}: ${await response.text()}`);
		}
	} catch (error) {
		if (!shutdown.signal.aborted) console.error('dev:full: the outbox drain failed:', error);
	} finally {
		// eslint-disable-next-line unicorn-js/no-top-level-assignment-in-function -- see the guard above
		isDraining = false;
	}
}
timers.push(setInterval(() => {
	void drainOutboxes();
}, DRAIN_INTERVAL_MS));

// The stand-in for the ops-check job: what it finds is in doula-ops's log.
const CHECK_INTERVAL_MS = 60_000;
async function runOpsCheck() {
	try {
		const [path] = opsRouteRequest('POST /api/internal/check');
		const response = await fetch(`${OPS_URL}${path}`, {
			method: 'POST',
			headers: { 'X-Internal-Secret': WORKER_SECRET }
		});
		if (!response.ok) {
			console.error(`dev:full: the ops check answered ${response.status}: ${await response.text()}`);
		}
	} catch (error) {
		if (!shutdown.signal.aborted) console.error('dev:full: the ops check failed:', error);
	}
}
timers.push(setInterval(() => {
	void runOpsCheck();
}, CHECK_INTERVAL_MS));
console.log(`Local mail is drained every ${DRAIN_INTERVAL_MS / 1000}s. Read it at ${MAILBOX_URL}/\n`);

// Vite's own binary rather than `bun run dev`, so the pid is the dev
// server's, not a wrapper's that would leave the server behind.
const vite = Bun.spawn([process.execPath, '--bun', './node_modules/.bin/vite', 'dev'], {
	stdio: ['inherit', 'inherit', 'inherit'],
	env: {
		...process.env,
		VITE_FIREBASE_AUTH_EMULATOR_HOST: `${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}`
	},
	onExit(_subprocess, exitCode) {
		void shutDown(exitCode ?? 0);
	}
});
servers.push(vite);

// ops/'s dev server (ADR-0062), against doula-ops and the operator tenant
// the stack seeded. The emulator has no TOTP, so the seeded operator carries
// its phone factor and the sign-in page asks for the code the emulator
// lists (#2556); ops/'s e2e suite relabels the factor instead.
const opsVite = Bun.spawn([process.execPath, '--bun', './node_modules/.bin/vite', 'dev'], {
	cwd: '../ops',
	stdio: ['ignore', 'inherit', 'inherit'],
	env: {
		...process.env,
		VITE_FIREBASE_AUTH_EMULATOR_HOST: `${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}`,
		VITE_OPS_TENANT_ID: OPS_TENANT_ID
	}
});
servers.push(opsVite);
await Bun.write(DEV_SERVER_PIDFILE, String(vite.pid));
await Bun.write(OPS_DEV_SERVER_PIDFILE, String(opsVite.pid));
console.log(`ops: ${OPS_DEV_SERVER_ORIGIN}/sign-in as ${SEEDED_OPERATOR.email} / ${SEEDED_OPERATOR.password}
ops code step: the Auth emulator texts nothing. After the password step, open
http://${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}/emulator/v1/projects/doula-cloud/tenants/${OPS_TENANT_ID}/verificationCodes
and type the newest "code" (the sign-in page links to it).
`);

try {
	await stackStep('starting the dev server', (watch) =>
		untilReady(watch, () => doesPortAnswer('localhost', DEV_SERVER_PORT))
	);
} catch (error) {
	report(error);
	await shutDown(1);
}
