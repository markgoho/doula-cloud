// `bun run --cwd app help:pictures <output directory> [page...]` -- takes Help's pictures (#4662).
//
// It starts the local stack from nothing, fills it, signs in as each reader and takes every picture on the lists in
// site/src/lib/help/content/shots/, or only the named pages' own. Each lands in the output directory as
// <page>/<name>.webp, with its size and its markers' places in <name>.json. It never touches Help's published pictures:
// help-pictures-compare.ts does, from two runs of this.
//
// It also writes menus.json: each reader's menu in the app, and where it differs from the one Help gives them.
//
// It exits 1, and says why, when a screen holds a name, an address or test wording no public picture may show, or when
// a shot can't be taken. site/src/lib/help/shots.ts says how to add a shot.
//
// CHROMIUM_PATH names the browser to use, where it isn't Playwright's own.
import { rm } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import type { ShotList } from '../../site/src/lib/help/shots';
import { E2E_EMULATOR_HOST, E2E_EMULATOR_PORT, PREVIEW_SERVER_ORIGIN } from '../e2e/ports';
import { defined } from '../src/testing/defined';
import { STOP_SIGNALS, stopStack } from '../e2e/stack';
import { directoryAt, SHOTS_DIRECTORY } from './helpPictures/directories';
import { helpMenuOf, MENU_SIGN_INS, menuDifference, readMenu, type MenuDifference } from './helpPictures/menus';
import { preparePublicSeed, startSeededStack, type Stack } from './helpPictures/seed';
import { picturesOf, signInOf, takePicture, type Picture } from './helpPictures/shoot';

const [outputArgument, ...pages] = process.argv.slice(2);
if (!outputArgument) throw new Error('usage: bun run --cwd app help:pictures <output directory> [page...]');
const output = directoryAt(outputArgument);

const startedAt = performance.now();
const laps = [startedAt];
function lap(name: string) {
	const now = performance.now();
	const seconds = (now - defined(laps.at(-1))) / 1000;
	console.log(`help:pictures: ${name}, ${seconds.toFixed(1)}s`);
	laps.push(now);
}

async function readShotLists(): Promise<ShotList[]> {
	const lists: ShotList[] = [];
	const files = [...new Bun.Glob('*.ts').scanSync(SHOTS_DIRECTORY)].toSorted((a, b) => a.localeCompare(b));
	for (const file of files) {
		const { default: list } = (await import(`${SHOTS_DIRECTORY}/${file}`)) as { default: ShotList };
		if (`${list.page}.ts` !== file) throw new Error(`help:pictures: ${file} says its page is ${list.page}`);
		lists.push(list);
	}
	return lists;
}

const lists = await readShotLists();
const unknown = pages.filter((page) => lists.every((list) => list.page !== page));
if (unknown.length > 0) throw new Error(`help:pictures: no shots for ${unknown.join(', ')}. There are some for: ${lists.map(({ page }) => page).join(', ')}.`);
const all = lists.flatMap((list) => picturesOf(list));
const names = all.map(({ page, name }) => `${page}/${name}`);
const repeated = names.filter((name, index) => names.indexOf(name) !== index);
if (repeated.length > 0) throw new Error(`help:pictures: two shots make ${repeated.join(', ')}`);
const wanted = all.filter(({ page }) => pages.length === 0 || pages.includes(page));

// Every scenario any list or menu uses, whichever pages were asked for: ids are handed out in order, so leaving one out would change the colors in the next.
const signIns = [...all.map((picture) => signInOf(picture)), ...MENU_SIGN_INS.map(({ signIn }) => signIn)];
const scenarios = new Set(signIns.flatMap((signIn) => (signIn === 'nobody' || signIn.practice === 'demo' ? [] : [signIn.practice])));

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
	await browser.close();
	lap(`take ${wanted.length} pictures`);
	const run = {
		pages: [...new Set(wanted.map(({ page }) => page))],
		pictures: wanted.map(({ page, name }) => `${page}/${name}`),
		isWhole: problems.length === 0
	};
	await Bun.write(`${output}/run.json`, `${JSON.stringify(run, undefined, '\t')}\n`);
} finally {
	await shutDown();
}
if (problems.length > 0) {
	console.error(`help:pictures: refused.\n${[...new Set(problems)].map((problem) => `  ${problem}`).join('\n')}`);
	process.exitCode = 1;
}
console.log(`help:pictures: ${wanted.length} pictures in ${output}, ${Math.round((performance.now() - startedAt) / 1000)}s in all`);
