// `bun run --cwd app help:pictures <output directory> [page...] [--stay]` -- takes Help's pictures (#4662).
//
// It starts the local stack from nothing, fills it, signs in as each reader and takes every picture on the lists in
// site/src/lib/help/content/shots/, or only the named pages' own. Each lands in the output directory as
// <page>/<name>.webp, with its size and its markers' places in <name>.json. It empties that directory first, so it takes
// none in the repository. Help's published pictures are help-pictures-compare.ts's to change, from two runs of this.
//
// It also writes menus.json: each reader's menu in the app, and where it differs from the one Help gives them.
//
// It exits 1, and says why, when a screen holds a name, an address or test wording no public picture may show, or when
// a shot can't be taken. site/src/lib/help/shots.ts says how to add a shot.
//
// With `--stay` the stack stays up while a shot list is written: each time a list is saved, the shots that changed in it
// are taken again, in seconds. It ends when a file named `stop` is put in the output directory, or after ten minutes with
// no change. Such a run is for looking at only. help:pictures:compare takes nothing from it.
//
// CHROMIUM_PATH names the browser to use, where it isn't Playwright's own.
import { rm } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import type { ShotList } from '../../site/src/lib/help/shots';
import { E2E_EMULATOR_HOST, E2E_EMULATOR_PORT, PREVIEW_SERVER_ORIGIN } from '../e2e/ports';
import { defined } from '../src/testing/defined';
import { STOP_SIGNALS, stopStack } from '../e2e/stack';
import { directoryAt, outputProblem, SHOTS_DIRECTORY } from './helpPictures/directories';
import { helpMenuOf, menuDifference, type MenuDifference } from './helpPictures/menuDifference';
import { MENU_SIGN_INS, readMenu } from './helpPictures/menus';
import { picturesOf, signInOf, type Picture } from './helpPictures/pictures';
import { preparePublicSeed, startSeededStack, type Stack } from './helpPictures/seed';
import { takePicture } from './helpPictures/shoot';

const STAY = '--stay';
const isStaying = process.argv.includes(STAY);
const [outputArgument, ...pages] = process.argv.slice(2).filter((argument) => argument !== STAY);
if (!outputArgument) throw new Error('usage: bun run --cwd app help:pictures <output directory> [page...] [--stay]');
const output = directoryAt(outputArgument);
const outputRefused = outputProblem(output);
if (outputRefused) throw new Error(`help:pictures: ${outputRefused}`);

const startedAt = performance.now();
const laps = [startedAt];
function lap(name: string) {
	const now = performance.now();
	const seconds = (now - defined(laps.at(-1))) / 1000;
	console.log(`help:pictures: ${name}, ${seconds.toFixed(1)}s`);
	laps.push(now);
}

// `edition` differs for each reading of a list that has changed, or Bun would answer with the first one it read.
async function readShotLists(edition = 0): Promise<ShotList[]> {
	const lists: ShotList[] = [];
	const files = [...new Bun.Glob('**/*.ts').scanSync(SHOTS_DIRECTORY)].toSorted((a, b) => a.localeCompare(b));
	for (const file of files) {
		const { default: list } = (await import(`${SHOTS_DIRECTORY}/${file}?${edition}`)) as { default: ShotList };
		if (`${list.page}.ts` !== file) throw new Error(`help:pictures: ${file} says its page is ${list.page}`);
		lists.push(list);
	}
	return lists;
}

const savedAt = () => Math.max(...[...new Bun.Glob('**/*.ts').scanSync(SHOTS_DIRECTORY)].map((file) => Bun.file(`${SHOTS_DIRECTORY}/${file}`).lastModified));
const isWanted = ({ page }: { page: string }) => pages.length === 0 || pages.includes(page);

const firstSavedAt = savedAt();
const lists = await readShotLists();
const unknown = pages.filter((page) => lists.every((list) => list.page !== page));
if (unknown.length > 0) throw new Error(`help:pictures: no shots for ${unknown.join(', ')}. There are some for: ${lists.map(({ page }) => page).join(', ')}.`);
const all = lists.flatMap((list) => picturesOf(list));
const names = all.map(({ page, name }) => `${page}/${name}`);
const repeated = names.filter((name, index) => names.indexOf(name) !== index);
if (repeated.length > 0) throw new Error(`help:pictures: two shots make ${repeated.join(', ')}`);
const wanted = all.filter((picture) => isWanted(picture));

// Every scenario any list or menu uses, whichever pages were asked for: each write is a second after the last, so leaving one out would change the times in the next.
const signIns = [...all.map((picture) => signInOf(picture)), ...MENU_SIGN_INS.map(({ signIn }) => signIn)];
const invitedBy = all.flatMap(({ shot }) => shot.invitedBy ?? []);
const typedBy = all.flatMap(({ shot }) => shot.typedBy ?? []);
const signedInTo = [...signIns, ...typedBy].flatMap((signIn) => (signIn === 'nobody' || signIn.practice === 'demo' ? [] : [signIn.practice]));
const scenarios = new Set([...signedInTo, ...invitedBy]);

preparePublicSeed();
await rm(output, { recursive: true, force: true });

const vite = [process.execPath, '--bun', './node_modules/.bin/vite'];
const build = Bun.spawn([...vite, 'build', '--mode', 'e2e'], {
	stdio: ['ignore', 'ignore', 'inherit'],
	env: { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: `${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}` }
});
let preview: Bun.Subprocess | undefined;
let stack: Stack | undefined;

async function shutDown() {
	preview?.kill();
	build.kill();
	await stack?.close();
	await stopStack({ quiet: true });
}
for (const signal of STOP_SIGNALS) {
	process.on(signal, () => {
		// eslint-disable-next-line unicorn/no-process-exit -- the stack is down and nothing is left to finish
		void shutDown().finally(() => process.exit(1));
	});
}

async function startPreview(): Promise<Bun.Subprocess> {
	const server = Bun.spawn([...vite, 'preview', '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'], env: process.env });
	for (;;) {
		if (server.exitCode !== null) throw new Error('help:pictures: the app did not start');
		try {
			await fetch(PREVIEW_SERVER_ORIGIN);
			return server;
		} catch {
			await Bun.sleep(100);
		}
	}
}

const problems: string[] = [];

function reportProblems() {
	if (problems.length === 0) return;
	console.error(`help:pictures: refused.\n${[...new Set(problems)].map((problem) => `  ${problem}`).join('\n')}`);
	problems.length = 0;
}

async function takeAll(running: Stack, queue: Picture[], browser: Awaited<ReturnType<typeof chromium.launch>>) {
	const worker = async () => {
		for (let picture = queue.shift(); picture; picture = queue.shift()) {
			const name = `${picture.page}/${picture.name}`;
			try {
				const { webp, facts, forbidden } = await takePicture(browser, running, picture);
				problems.push(...forbidden.map((line) => `${name} shows ${line}`));
				await Bun.write(`${output}/${name}.webp`, webp);
				await Bun.write(`${output}/${name}.json`, `${JSON.stringify(facts, undefined, '\t')}\n`);
			} catch (error) {
				problems.push(`${name} was not taken: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
	};
	const atOnce = Math.min(4, navigator.hardwareConcurrency);
	await Promise.all(Array.from({ length: atOnce }, worker));
}

const IDLE_LIMIT_MS = 10 * 60_000;

async function stay(running: Stack, browser: Awaited<ReturnType<typeof chromium.launch>>) {
	const stop = Bun.file(`${output}/stop`);
	const taken = new Map(wanted.map(({ page, name, shot }) => [`${page}/${name}`, JSON.stringify(shot)]));
	let last = firstSavedAt;
	let changedAt = performance.now();
	let edition = 1;
	while (performance.now() - changedAt < IDLE_LIMIT_MS && !(await stop.exists())) {
		reportProblems();
		await Bun.sleep(300);
		const saved = savedAt();
		if (saved === last) continue;
		last = saved;
		changedAt = performance.now();
		laps.push(changedAt);
		try {
			const saidNow = await readShotLists(edition++);
			const changed = saidNow.filter((list) => isWanted(list)).flatMap((list) => picturesOf(list)).filter((picture) => taken.get(`${picture.page}/${picture.name}`) !== JSON.stringify(picture.shot));
			for (const { page, name, shot } of changed) taken.set(`${page}/${name}`, JSON.stringify(shot));
			await takeAll(running, [...changed], browser);
			lap(`take ${changed.map(({ page, name }) => `${page}/${name}`).join(', ') || 'nothing, as no shot changed'}`);
		} catch (error) {
			problems.push(error instanceof Error ? error.message : String(error));
		}
	}
}

async function readMenus(running: Stack, browser: Awaited<ReturnType<typeof chromium.launch>>) {
	const menus: { reader: string; person: string; menu: string[] }[] = [];
	const differences: MenuDifference[] = [];
	for (const { reader, signIn } of MENU_SIGN_INS) {
		const person = signIn.person ?? `the Owner of ${signIn.practice}`;
		const menu = await readMenu(browser, running, signIn);
		menus.push({ reader, person, menu });
		const difference = menuDifference(menu, helpMenuOf(reader));
		if (!difference) continue;
		differences.push({ reader, person, ...difference });
		const said = [
			...difference.missingFromHelp.map((name) => `${name} is in the app and not in Help`),
			...difference.missingFromApp.map((name) => `${name} is in Help and not in the app`),
			...(difference.isOrderDifferent ? ['the order is different'] : [])
		];
		console.log(`help:pictures: the menu of ${reader} (${person}) differs from Help's: ${said.join('; ')}`);
	}
	if (differences.length === 0) console.log("help:pictures: every reader's menu matches Help's");
	await Bun.write(`${output}/menus.json`, `${JSON.stringify({ menus, differences }, undefined, '\t')}\n`);
}

try {
	stack = await startSeededStack(scenarios, lap);
	if ((await build.exited) !== 0) throw new Error('help:pictures: the app did not build');
	preview = await startPreview();
	lap('wait for the app');
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
	for (const signIn of signIns) if (signIn !== 'nobody') await stack.sessionFor(signIn);
	await stack.freeze();
	await readMenus(stack, browser);
	await takeAll(stack, [...wanted], browser);
	lap(`take ${wanted.length} pictures`);
	if (isStaying) {
		console.log(`help:pictures: staying up. Save a shot list to take what changed in it, and put a file at ${output}/stop to end.`);
		await stay(stack, browser);
	}
	await browser.close();
	const run = {
		pages: [...new Set(wanted.map(({ page }) => page))],
		pictures: wanted.map(({ page, name }) => `${page}/${name}`),
		isWhole: problems.length === 0
	};
	if (!isStaying) await Bun.write(`${output}/run.json`, `${JSON.stringify(run, undefined, '\t')}\n`);
} finally {
	await shutDown();
}
if (problems.length > 0) process.exitCode = 1;
reportProblems();
console.log(`help:pictures: ${wanted.length} pictures in ${output}, ${Math.round((performance.now() - startedAt) / 1000)}s in all`);
