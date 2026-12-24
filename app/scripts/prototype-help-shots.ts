// PROTOTYPE (#4303), throwaway: one command that starts the stack, pins every
// clock to one instant, seeds the demo Practice and two solo Practices, and
// shoots every section in the left nav for every kind of reader.
//
//   bun scripts/prototype-help-shots.ts <output directory> [passes]
//
// Every pass shoots the same seeded stack again, into pass-1, pass-2, ...
import { availableParallelism } from 'node:os';
import { chromium, request, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { signIn } from '../e2e/auth';
import { API_URL, DEV_SERVER_ORIGIN, E2E_EMULATOR_HOST, E2E_EMULATOR_PORT, PREVIEW_SERVER_ORIGIN } from '../e2e/ports';
import { execSQL, startStack, stopStack } from '../e2e/stack';

const [outputDirectory, passes = '1'] = process.argv.slice(2);
if (!outputDirectory) throw new Error('usage: bun scripts/prototype-help-shots.ts <output directory> [passes]');

// A Tuesday at 10:00 in the Practice's zone. The seed starts here, and every
// image is taken "half an hour later", however long the seed really took.
const SEED_AT = '2027-03-02T15:00:00Z';
const SHOOT_AT = '2027-03-02T15:30:00Z';

const SECTIONS = ['Overview', 'Clients', 'On call', 'Schedule', 'Invoices', 'Contracts', 'Offers', 'Staff', 'Settings'];
const SIZES = [
	{ name: 'phone', width: 375, height: 740 },
	{ name: 'desktop', width: 1280, height: 800 }
];
const THEMES = ['light', 'dark'] as const;
const READERS = [
	{ name: 'owner', email: 'renata.alvarez@sim.doula.cloud' },
	{ name: 'admin', email: 'dee.whitlock@sim.doula.cloud' },
	{ name: 'employee', email: 'priya.raman@sim.doula.cloud' },
	{ name: 'contractor', email: 'lena.vasquez@sim.doula.cloud' }
];
const NOT_FOR_THE_PUBLIC = /[^\n]*(sandbox|test mode|localhost|127\.0\.0\.1|emulator|sim\.doula\.cloud|example\.com|demo-seed|<script>|verify your email|confirm your email|two-factor)[^\n]*/gi;

const startedAt = performance.now();
const timings: Record<string, number> = {};
let lapAt = startedAt;
function lap(name: string) {
	const now = performance.now();
	timings[name] = Math.round((now - lapAt) / 100) / 10;
	lapAt = now;
	console.log(`help-shots: ${name} ${timings[name]}s`);
}

// The database's now() and the BFF's clock both follow this row.
function pinStackClock(instant: string) {
	execSQL(`UPDATE sim.offset_row SET delta = timestamptz '${instant}' - pg_catalog.now()`);
}

// The seed reads its own process's clock and Math.random in a few places.
function pinProcess(instant: string) {
	const RealDate = Date;
	const shift = RealDate.parse(instant) - RealDate.now();
	globalThis.Date = class extends RealDate {
		constructor(...values: unknown[]) {
			if (values.length === 0) super(RealDate.now() + shift);
			else super(...(values as [number]));
		}
		static now() {
			return RealDate.now() + shift;
		}
	} as DateConstructor;
	let state = 4303;
	Math.random = () => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return state / 2 ** 32;
	};
}

interface Reader {
	name: string;
	practiceId: string;
	cookie: string;
}

interface Shot {
	reader: string;
	section: string;
	size: string;
	theme: string;
	file: string;
	bytes: number;
	hash: string;
	text: string;
	flagged: string[];
	pageHeight: number;
}

// One call at a time, so ids are handed out in the same order on every run.
function oneAtATime(context: APIRequestContext): APIRequestContext {
	let last: Promise<unknown> = Promise.resolve();
	return new Proxy(context, {
		get(target, name) {
			const value: unknown = Reflect.get(target, name);
			if (typeof value !== 'function') return value;
			const call = value.bind(target) as (...values: unknown[]) => unknown;
			if (!['fetch', 'get', 'post', 'put', 'patch', 'delete'].includes(String(name))) return call;
			return (...values: unknown[]) => {
				const next = last.then(() => call(...values));
				last = next.catch(() => {});
				return next;
			};
		}
	});
}

async function seed(): Promise<Reader[]> {
	const { seedDemoPractice } = await import('./demo-practice');
	const { SCENARIOS } = await import('./scenarios');
	const { signInWithPassword } = await import('./seedThroughBff');
	const context = oneAtATime(await request.newContext());
	try {
		const { practiceId } = await seedDemoPractice(context);
		lap('seed demo Practice');
		const readers: Reader[] = [];
		for (const { name, email } of READERS) {
			const headers = await signIn(context, API_URL, (await signInWithPassword(context, email))!);
			readers.push({ name, practiceId, cookie: headers.Cookie.replace('__session=', '') });
		}
		for (const [name, scenario] of [['solo', 'on-call-one-doula'], ['brand-new', 'fresh-practice']] as const) {
			const result = await SCENARIOS[scenario]!.run(context, new Set());
			readers.push({ name, practiceId: result.practiceId, cookie: result.ownerCookie });
		}
		lap('seed solo Practices');
		return readers;
	} finally {
		await context.dispose();
	}
}

async function settle(page: Page) {
	await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => { console.log(`help-shots: the network never went idle: ${page.url()}`); });
	await page.evaluate(() => document.fonts.ready.then(() => {}));
	let before = '';
	let stillFor = 0;
	const giveUpAt = performance.now() + 10_000;
	for (;;) {
		await page.waitForTimeout(150);
		// A closed drawer can hold a skeleton for good, so only a visible one counts.
		const now = await page.evaluate(() => {
			const isBusy = [...document.querySelectorAll('[aria-busy="true"]')].some((each) => each.checkVisibility());
			const isDrawing = [...document.images].some((image) => image.checkVisibility() && !image.complete && image.loading !== 'lazy');
			return isBusy || isDrawing || document.querySelector('nav') === null ? '' : document.body.innerHTML;
		});
		stillFor = now !== '' && now === before ? stillFor + 1 : 0;
		if (stillFor === 3) return;
		if (performance.now() > giveUpAt) {
			console.log(`help-shots: never still: ${page.url()}`);
			return;
		}
		before = now;
	}
}

async function open(browser: Browser, reader: Reader, size: (typeof SIZES)[number]) {
	const context = await browser.newContext({
		viewport: { width: size.width, height: size.height },
		deviceScaleFactor: 2,
		isMobile: size.name === 'phone',
		hasTouch: size.name === 'phone',
		reducedMotion: 'reduce',
		timezoneId: 'America/New_York',
		locale: 'en-US',
		serviceWorkers: 'block'
	});
	await context.clock.setFixedTime(new Date(SHOOT_AT));
	await context.addCookies([{ name: '__session', value: reader.cookie, url: PREVIEW_SERVER_ORIGIN, httpOnly: true, secure: false, sameSite: 'Lax' }]);
	return context;
}

// The sections this reader's own nav offers, by the names it shows.
async function navOf(browser: Browser, reader: Reader): Promise<Map<string, string>> {
	const context = await open(browser, reader, SIZES[1]!);
	const page = await context.newPage();
	await page.goto(`${PREVIEW_SERVER_ORIGIN}/practices/${reader.practiceId}`);
	await settle(page);
	const links = await page.locator('nav a').evaluateAll((all) => all.map((link) => [link.textContent.trim(), link.getAttribute('href') ?? ''] as const));
	await context.close();
	return new Map(links.filter(([label]) => SECTIONS.includes(label)));
}

async function shootAll(browser: Browser, readers: Reader[], navs: Map<string, Map<string, string>>, directory: string): Promise<Shot[]> {
	const shots: Shot[] = [];
	const jobs = readers.flatMap((reader) => SIZES.map((size) => async () => {
		const context = await open(browser, reader, size);
		const page = await context.newPage();
		for (const section of SECTIONS) {
			const href = navs.get(reader.name)!.get(section);
			if (href === undefined) continue;
			await page.goto(`${PREVIEW_SERVER_ORIGIN}${href}`);
			await settle(page);
			for (const theme of THEMES) {
			await page.emulateMedia({ colorScheme: theme });
			const file = `${section.toLowerCase().replace(' ', '-')}--${reader.name}--${size.name}--${theme}.png`;
			const image = await page.screenshot({ path: `${directory}/${file}`, animations: 'disabled', caret: 'hide' });
			const { text, pageHeight } = await page.evaluate(() => ({ text: document.body.innerText, pageHeight: document.documentElement.scrollHeight }));
			shots.push({
				reader: reader.name,
				section,
				size: size.name,
				theme,
				file,
				bytes: image.length,
				hash: new Bun.CryptoHasher('sha256').update(image).digest('hex'),
				text,
				flagged: text.match(NOT_FOR_THE_PUBLIC) ?? [],
				pageHeight
			});
			}
		}
		await context.close();
	}));
	const worker = async () => {
		for (let job = jobs.shift(); job; job = jobs.shift()) await job();
	};
	await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, worker));
	return shots.toSorted((a, b) => a.file.localeCompare(b.file));
}

// HELP_SHOTS_KEEP=1 leaves the seeded stack up and writes who to sign in as;
// HELP_SHOTS_FROM=<that file> shoots that stack again without seeding.
const keep = process.env.HELP_SHOTS_KEEP === '1';
const from = process.env.HELP_SHOTS_FROM;

process.env.HELP_SHOTS_IDS = '1';
process.env.EXTRA_EXPECTED_ORIGINS = PREVIEW_SERVER_ORIGIN;
const vite = [process.execPath, '--bun', './node_modules/.bin/vite'];
const build = Bun.spawn(from ? ['true'] : [...vite, 'build'], {
	stdio: ['ignore', 'ignore', 'inherit'],
	env: { ...process.env, VITE_FIREBASE_AUTH_EMULATOR_HOST: `${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}` }
});
if (!from) stopStack({ quiet: true });
let preview: Bun.Subprocess | undefined;
try {
	let readers: Reader[];
	if (from) {
		readers = await Bun.file(from).json() as Reader[];
	} else {
		await startStack(DEV_SERVER_ORIGIN);
		lap('start the stack');
		pinStackClock(SEED_AT);
		pinProcess(SEED_AT);
		readers = await seed();
		if (keep) await Bun.write(`${outputDirectory}/readers.json`, JSON.stringify(readers));
	}
	pinStackClock(SHOOT_AT);
	if ((await build.exited) !== 0) throw new Error('help-shots: the app did not build');
	lap('wait for the app build');
	preview = Bun.spawn([...vite, 'preview', '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'], env: process.env });
	while (!(await fetch(PREVIEW_SERVER_ORIGIN).then(() => true, () => false))) await Bun.sleep(100);
	const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
	const navs = new Map(await Promise.all(readers.map(async (reader) => [reader.name, await navOf(browser, reader)] as const)));
	const nav = Object.fromEntries([...navs].map(([name, links]) => [name, SECTIONS.filter((section) => links.has(section))]));
	for (let pass = 1; pass <= Number(passes); pass++) {
		const shots = await shootAll(browser, readers, navs, `${outputDirectory}/pass-${pass}`);
		lap(`shoot pass ${pass}`);
		await Bun.write(`${outputDirectory}/pass-${pass}/manifest.json`, JSON.stringify({ nav, timings, total: Math.round((performance.now() - startedAt) / 1000), shots }, undefined, '\t'));
		console.log(`help-shots: pass ${pass}: ${shots.length} images, ${Math.round(shots.reduce((sum, shot) => sum + shot.bytes, 0) / 1024)} KiB, ${Math.round((performance.now() - startedAt) / 1000)}s from a cold start`);
	}
	await browser.close();
} finally {
	preview?.kill();
	build.kill();
	if (!keep && !from) stopStack({ quiet: true });
}
