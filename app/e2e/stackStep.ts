import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';

// Real time for the stack, a hand-moved clock for scripts/stack-step.test.ts.
export interface StepTimer {
	now(): number;
	sleep(ms: number): Promise<void>;
}

// performance.now() rather than Date.now(): a laptop that sleeps mid-start
// must not wake to a step that looks stuck.
const REAL_TIMER: StepTimer = {
	now: () => performance.now(),
	sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); })
};

// A failure whose message is all a person needs, so it is printed with no stack trace.
export class StackStepError extends Error {
	readonly exitCode: number;

	constructor(message: string, exitCode = 1) {
		super(message);
		this.name = 'StackStepError';
		this.stack = message;
		this.exitCode = exitCode;
	}
}

// What a step's work is given: a way to say it moved, and word that it has to stop.
export interface StepWatch {
	name: string;
	// Reports the step's state. A state that differs from the last one is progress.
	seen: (state: string) => void;
	signal: AbortSignal;
	sleep: (ms: number) => Promise<void>;
}

export interface StepLimits {
	// How long a step may go with no progress.
	stallMs: number;
	// How long the whole job may take, counted from `since`.
	ceilingMs: number;
	// When the job this step belongs to began. Unset, the ceiling is the step's own.
	since?: number;
	// How long before the first "still ..." line.
	slowAfterMs?: number;
	interrupt?: AbortSignal;
}

/**
 * How long the stack may take (#4126). `stallMs` is how long one step may go
 * with nothing new to show, and is what ends a stuck one: on a 16-CPU
 * machine at a load of 52 with a busy disk, Postgres went 59 seconds without
 * a sign while it set itself up. `startMs` and
 * `stopMs` are ceilings over a whole start or stop. `callMs` is for a single
 * SQL statement or request, which shows nothing while it runs. CI's runner
 * holds one stack, and a start that cannot work has to fail there well inside
 * the step's own timeout, which scripts/stack-step.test.ts checks.
 */
export function stackLimits(isCI: boolean) {
	return isCI
		? { stallMs: 60_000, startMs: 300_000, stopMs: 60_000, callMs: 30_000 }
		: { stallMs: 180_000, startMs: 1_200_000, stopMs: 600_000, callMs: 120_000 };
}

const POLL_MS = 250;
const SLOW_LINE_EVERY_MS = 10_000;
// How long a step that was told to stop has to clear up after itself.
const GRACE_MS = 10_000;

export function seconds(ms: number): string {
	return `${Math.round(ms / 1000)}s`;
}

async function isSettled(work: Promise<unknown>): Promise<boolean> {
	try {
		await work;
	} catch {
		// runStep awaits the same promise, and that is where the error surfaces.
	}
	return true;
}

async function isStillWaiting(timer: StepTimer, ms: number): Promise<boolean> {
	await timer.sleep(ms);
	return false;
}

function lastLine(state: string): string {
	return state.trim().split('\n').at(-1)?.trim().slice(0, 300) ?? '';
}

/**
 * Runs one step of bringing the stack up or taking it down. A step that
 * keeps reporting something new runs on; one that reports nothing new for
 * `stallMs`, or a job past its ceiling, is stopped, and the error names the
 * step, the limit and what `help` says to do. `name` reads after "still":
 * "applying the migrations".
 */
export async function runStep<T>(
	name: string,
	{ stallMs, ceilingMs, since, slowAfterMs = SLOW_LINE_EVERY_MS, interrupt }: StepLimits,
	help: () => string,
	work: (watch: StepWatch) => Promise<T>,
	timer: StepTimer = REAL_TIMER,
	say: (line: string) => void = console.error
): Promise<T> {
	interrupt?.throwIfAborted();
	const started = timer.now();
	const jobStarted = since ?? started;
	let changedAt = started;
	let state = '';
	let nextLineAt = started + slowAfterMs;
	const stop = new AbortController();

	const running = work({
		name,
		seen(next) {
			if (next === state) return;
			state = next;
			changedAt = timer.now();
		},
		signal: stop.signal,
		sleep: (ms) => timer.sleep(ms)
	});
	const settled = isSettled(running);
	const isSettledWithin = (ms: number) => Promise.race([settled, isStillWaiting(timer, ms)]);

	const gaveUp = (now: number): string | undefined => {
		if (now - changedAt >= stallMs) return `Nothing changed for ${seconds(stallMs)}, which is the limit.`;
		if (now - jobStarted >= ceilingMs) return `The limit is ${seconds(ceilingMs)} in all, and it was still going.`;
		return undefined;
	};

	while (!(await isSettledWithin(POLL_MS))) {
		const now = timer.now();
		const why = gaveUp(now);
		if (why || interrupt?.aborted) {
			const seen = lastLine(state);
			const reason: unknown = interrupt?.aborted
				? interrupt.reason
				: new StackStepError(
						[`stack: gave up ${name} after ${seconds(now - started)}. ${why}`, seen && `Last seen: ${seen}`, help()]
							.filter(Boolean)
							.join('\n')
					);
			stop.abort(reason);
			await isSettledWithin(GRACE_MS);
			throw reason;
		}
		if (now >= nextLineAt) {
			say(`stack: still ${name} (${seconds(now - started)})`);
			nextLineAt = now + SLOW_LINE_EVERY_MS;
		}
	}
	return running;
}

// Asks `isReady` until it says yes, or until the process it is waiting on exits.
export async function untilReady(
	{ name, signal, sleep }: StepWatch,
	isReady: () => Promise<boolean>,
	exited: Promise<string> = new Promise(() => {})
): Promise<void> {
	let exit: string | undefined;
	void (async () => { exit = await exited; })();
	while (!(await isReady())) {
		signal.throwIfAborted();
		await sleep(POLL_MS);
		if (exit !== undefined) throw new StackStepError(`stack: failed ${name}: ${exit}`);
	}
}

export function doesPortAnswer(host: string, port: number): Promise<boolean> {
	return new Promise((resolve) => {
		const socket = createConnection({ host, port }, () => {
			socket.end();
			resolve(true);
		});
		socket.on('error', () => {
			socket.destroy();
			resolve(false);
		});
	});
}

/**
 * Signals a process started `detached`, and everything it started: such a
 * process leads a group whose id is its own pid. False when none is left.
 */
export function isGroupSignaled(pid: number, signal: NodeJS.Signals | 0): boolean {
	try {
		return process.kill(-pid, signal);
	} catch {
		return false;
	}
}

const KILL_AFTER_MS = 5000;

// Stops a group and waits until it is gone, forcing it when it does not go by itself.
export async function endGroup({ sleep }: Pick<StepWatch, 'sleep'>, pid: number): Promise<void> {
	if (!isGroupSignaled(pid, 'SIGTERM')) return;
	for (let waited = 0; isGroupSignaled(pid, 0) && waited < 2 * KILL_AFTER_MS; waited += POLL_MS) {
		if (waited === KILL_AFTER_MS) isGroupSignaled(pid, 'SIGKILL');
		await sleep(POLL_MS);
	}
}

interface CommandOptions {
	cwd?: string;
	env?: NodeJS.ProcessEnv;
	// Passes the command's output on as it comes. Off, only a failure shows it.
	isEchoed?: boolean;
}

/**
 * Runs a command to its end; each thing it prints counts as progress. It
 * leads a group of its own, so stopping the step stops what the command
 * started too.
 */
export function runCommand(
	watch: StepWatch,
	[file, ...arguments_]: readonly [string, ...string[]],
	{ cwd, env, isEchoed = false }: CommandOptions = {}
): Promise<{ code: number | null; output: string }> {
	return new Promise((resolve, reject) => {
		const child = spawn(file, arguments_, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
		let output = '';
		for (const [from, to] of [[child.stdout, process.stdout], [child.stderr, process.stderr]] as const) {
			from.on('data', (chunk: Buffer) => {
				const text = chunk.toString('utf8');
				output += text;
				if (isEchoed) to.write(chunk);
				watch.seen(text);
			});
		}
		let ending: Promise<void> | undefined;
		const stop = () => {
			if (child.pid !== undefined) ending = endGroup(watch, child.pid);
		};
		watch.signal.addEventListener('abort', stop, { once: true });
		child.on('error', reject);
		child.on('close', (code) => {
			watch.signal.removeEventListener('abort', stop);
			void (async () => {
				await ending;
				resolve({ code, output });
			})();
		});
	});
}

// runCommand for a command that has to succeed.
export async function mustRun(
	watch: StepWatch,
	command: readonly [string, ...string[]],
	options: CommandOptions = {}
): Promise<string> {
	const { code, output } = await runCommand(watch, command, options);
	watch.signal.throwIfAborted();
	if (code !== 0) {
		const shown = options.isEchoed ? 'Its output is above.' : output.trim() || '(no output)';
		throw new StackStepError(`stack: failed ${watch.name} (code ${code}). ${shown}`);
	}
	return output;
}
