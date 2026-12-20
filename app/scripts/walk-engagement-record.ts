import { defined } from '../src/testing/defined';
// `bun run walk:engagement <base URL> <output directory>` -- one scripted walk
// of the Engagement record (#3100) against the demo Practice `bun run dev:full`
// seeds. For each reader (Owner, employee Doula, contractor) and each seeded
// state it opens the header with the section list, then every pane, at 320,
// 375, 768 and 1280, and records whether the page overflows sideways. It saves
// an image only for the states and widths a grader reads (IMAGE_STATES,
// IMAGE_WIDTHS), in both themes. Loading and a refused read are shot once per
// pane, at 375 dark. Its product is overflow.json and those images.
//
// Not a Playwright test: the e2e and unit runs never match this file.
import { chromium, request, type Browser, type Page, type Route } from '@playwright/test';
import { signIn } from '../e2e/auth';
import { API_URL } from '../e2e/ports';
import { send, signInWithPassword } from './seedThroughBff';

const [baseUrl, outputDirectory, only] = process.argv.slice(2);
if (!baseUrl || !outputDirectory) {
	throw new Error('usage: bun scripts/walk-engagement-record.ts <base URL> <output directory>');
}

const WIDTHS = [320, 375, 768, 1280] as const;
const THEMES = ['dark', 'light'] as const;
const HEIGHT = 800;
const AT_ONCE = 8;
const IMAGE_WIDTHS: ReadonlySet<number> = new Set([375, 1280]);
const IMAGE_STATES: Readonly<Record<string, readonly string[]>> = {
	owner: ['full-record', 'postpartum-live-birth', 'no-doula-six-offers-long-note', 'fee-paid-invoice-void', 'contract-voided', 'loss', 'empty', 'loading', 'refused'],
	doula: ['full-record'],
	contractor: ['fee-paid-invoice-void']
};

const SHOULD_SAVE_EVERY_IMAGE = process.env.WALK_ALL_IMAGES === '1';

function hasImage(where: Where): boolean {
	if (SHOULD_SAVE_EVERY_IMAGE) return true;
	return IMAGE_WIDTHS.has(where.width) && (IMAGE_STATES[where.reader] ?? []).includes(where.state);
}

const READERS = [
	{ name: 'owner', email: 'renata.alvarez@sim.doula.cloud' },
	{ name: 'doula', email: 'priya.raman@sim.doula.cloud' },
	{ name: 'contractor', email: 'lena.vasquez@sim.doula.cloud' }
] as const;

type Reader = (typeof READERS)[number];

// Each seeded state, on the demo Engagement that holds it (demo-practice.ts).
const STATES: readonly { state: string; client: string }[] = [
	{ state: 'full-record', client: 'Millie Boyd' },
	{ state: 'intake-contract-sent', client: 'Grace Whitfield' },
	{ state: 'completed', client: 'Jamie Bishop' },
	{ state: 'loss', client: 'Mira Castellanos' },
	{ state: 'postpartum-live-birth', client: 'Imani Brooks' },
	{ state: 'outcome-unknown', client: 'Avery Grier' },
	{ state: 'erased-client', client: 'Erased Client' },
	{ state: 'no-due-date-short-note', client: 'Imogen Okafor' },
	{ state: 'no-doula-six-offers-long-note', client: 'Tamsin Reyes' },
	{ state: 'fee-paid-invoice-void', client: 'Morgan Grier' },
	{ state: 'fee-unpaid', client: 'Reese Bishop' },
	{ state: 'busy-visits', client: 'Morgan Calloway' },
	{ state: 'contract-draft', client: 'Odalys Reyes' },
	{ state: 'contract-voided', client: 'Willa Sandoval' },
	{ state: 'invoice-written-off', client: 'Morgan Bishop' },
	{ state: 'empty', client: 'Ingrid Larsen' }
];

// The request behind each pane, for the loading and refused shots.
const PANE_READS: readonly { pane: string; pattern: RegExp }[] = [
	{ pane: 'record', pattern: /\/engagements\/[^/?]+$/ },
	{ pane: 'on-call', pattern: /\/engagements\/[^/]+\/on-call$/ },
	{ pane: 'visits', pattern: /\/engagements\/[^/]+\/visits$/ },
	{ pane: 'messages', pattern: /\/engagements\/[^/]+\/messages$/ },
	{ pane: 'contract', pattern: /\/engagements\/[^/]+\/contract$/ },
	{ pane: 'invoices', pattern: /\/engagements\/[^/]+\/contract\/invoices$/ },
	{ pane: 'offers', pattern: /\/engagements\/[^/]+\/offers$/ },
	{ pane: 'doula-fees', pattern: /\/engagements\/[^/]+\/doula-fees$/ },
	{ pane: 'birth-plan', pattern: /\/engagements\/[^/]+\/plans\/birth_plan$/ },
	{ pane: 'care-plan', pattern: /\/engagements\/[^/]+\/plans\/care_plan$/ },
	{ pane: 'activity', pattern: /\/engagements\/[^/]+\/activity$/ },
	{ pane: 'details', pattern: /\/clients\/[^/?]+$/ }
];

interface Reach {
	practiceId: string;
	cookie: string;
	engagements: Map<string, string>;
}

interface Where {
	reader: string;
	state: string;
	pane: string;
	theme: string;
	width: number;
}

interface Shot extends Where {
	file: string;
	isOverflowing: boolean;
	scrollWidth: number;
	clientWidth: number;
	offenders: string[];
}

const shots: Shot[] = [];
const notes: { reader: string; state: string; what: string }[] = [];

async function reachOf(reader: Reader): Promise<Reach> {
	const context = await request.newContext();
	try {
		const idToken = await signInWithPassword(context, reader.email);
		if (idToken === undefined) throw new Error(`walk: ${reader.email} has no account; is the demo seed up?`);
		const headers = await signIn(context, API_URL, idToken);
		const { memberships } = await send<{ memberships: { practiceId: string; practiceName: string }[] }>(context, 'GET', '/api/staff/session', headers);
		const practiceId = memberships.find((membership) => membership.practiceName.startsWith('Rooted'))!.practiceId;
		const clients = new Map<string, string>();
		let cursor = '';
		do {
			const page = await send<{ items: { clientId: string; name: string }[]; nextCursor?: string }>(
				context,
				'GET',
				`/api/practices/${practiceId}/clients?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
				headers
			);
			for (const item of page.items) clients.set(item.name, item.clientId);
			cursor = page.nextCursor ?? '';
		} while (cursor);
		const engagements = new Map<string, string>();
		for (const { client } of STATES) {
			const clientId = clients.get(client);
			if (clientId === undefined) continue;
			const detail = await send<{ engagements: { engagementId: string }[] }>(context, 'GET', `/api/practices/${practiceId}/clients/${clientId}`, headers);
			if (detail.engagements[0]) engagements.set(client, detail.engagements[0].engagementId);
		}
		return { practiceId, cookie: headers.Cookie.replace(/^__session=/, '').split(';', 1).join(''), engagements };
	} finally {
		await context.dispose();
	}
}

async function didFinish(work: Promise<unknown>): Promise<boolean> {
	try {
		await work;
		return true;
	} catch {
		return false;
	}
}

function probe(page: Page) {
	return page.evaluate(() => {
		const root = document.documentElement;
		const isOverflowing = root.scrollWidth > root.clientWidth;
		const offenders: string[] = [];
		if (isOverflowing) {
			for (const element of document.querySelectorAll('body *')) {
				const box = element.getBoundingClientRect();
				if (box.width > 0 && box.right > root.clientWidth + 1) {
					const text = element.textContent.trim().replaceAll(/\s+/g, ' ').slice(0, 40);
					const firstClass = typeof element.className === 'string' ? element.className.split(' ', 1)[0] : '';
					offenders.push(`${element.tagName.toLowerCase()}${firstClass ? `.${firstClass}` : ''} right=${Math.round(box.right)} "${text}"`);
					if (offenders.length >= 3) break;
				}
			}
		}
		return { isOverflowing, scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, offenders };
	});
}

async function settle(page: Page) {
	await didFinish(page.waitForLoadState('networkidle', { timeout: 1500 }));
	await page.waitForTimeout(250);
}

async function shoot(page: Page, where: Where) {
	const file = `${where.reader}-${where.state}-${where.pane}-${where.theme}-${where.width}.png`;
	const measured = await probe(page);
	if (!hasImage(where)) {
		shots.push({ file: '', ...where, ...measured });
		return;
	}
	const isWhole = await didFinish(page.screenshot({ path: `${outputDirectory}/${file}`, fullPage: true }));
	if (!isWhole) {
		await page.screenshot({ path: `${outputDirectory}/${file}` });
		notes.push({ reader: where.reader, state: where.state, what: `${file}: the full page would not shoot; shot the viewport` });
	}
	shots.push({ file, ...where, ...measured });
}

async function openRecord(page: Page, reach: Reach, engagementId: string) {
	await page.goto(`${baseUrl}/practices/${reach.practiceId}/engagements/${engagementId}`);
	await page.waitForSelector('nav a.line', { timeout: 20_000 });
	await settle(page);
}

async function walkPane(page: Page, reach: Reach, engagementId: string, where: Where, href: string) {
	const pane = href.slice(1);
	for (const attempt of [1, 2]) {
		try {
			await page.locator(`nav a.line[href="${href}"]`).click({ timeout: 10_000 });
			await settle(page);
			await shoot(page, { ...where, pane });
			await page.goBack();
			await page.waitForSelector('nav a.line');
			await page.waitForTimeout(100);
			return;
		} catch (error) {
			notes.push({ reader: where.reader, state: where.state, what: `${where.theme} ${where.width} ${pane}, try ${attempt}: ${String(error).slice(0, 120)}` });
			await didFinish(openRecord(page, reach, engagementId));
		}
	}
}

async function walkState(page: Page, reach: Reach, where: Where, client: string) {
	if (only && !new RegExp(only).test(`${where.reader}-${where.state}-${where.theme}-${where.width}`)) return;
	const engagementId = reach.engagements.get(client);
	if (engagementId === undefined) {
		if (where.theme === 'light' && where.width === WIDTHS[0]) {
			notes.push({ reader: where.reader, state: where.state, what: `${client} is not on this reader's Clients list` });
		}
		return;
	}
	if (!(await didFinish(openRecord(page, reach, engagementId)))) {
		notes.push({ reader: where.reader, state: where.state, what: `${where.theme} ${where.width}: the record did not open` });
		return;
	}
	await shoot(page, { ...where, pane: 'list' });
	const hrefs = await page.locator('nav a.line').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
	for (const href of hrefs) await walkPane(page, reach, engagementId, where, href);
}

async function walkReader(browser: Browser, reader: Reader, reach: Reach, theme: (typeof THEMES)[number], width: number) {
	const context = await browser.newContext({ viewport: { width, height: HEIGHT }, colorScheme: theme });
	await context.addCookies([{ name: '__session', value: reach.cookie, url: baseUrl, httpOnly: true, secure: false, sameSite: 'Lax' }]);
	const page = await context.newPage();
	for (const { state, client } of STATES) {
		const where = { reader: reader.name, state, pane: '', theme, width };
		if (theme === 'light' || hasImage(where)) await walkState(page, reach, where, client);
	}
	await context.close();
}

async function walkUnreadPane(browser: Browser, reach: Reach, mode: 'loading' | 'refused', pane: string, pattern: RegExp) {
	const context = await browser.newContext({ viewport: { width: 375, height: HEIGHT }, colorScheme: 'dark' });
	await context.addCookies([{ name: '__session', value: reach.cookie, url: baseUrl, httpOnly: true, secure: false, sameSite: 'Lax' }]);
	const page = await context.newPage();
	const held = Promise.withResolvers<void>();
	const handler = async (route: Route) => {
		if (route.request().method() !== 'GET') return route.continue();
		if (mode === 'refused') {
			return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'You do not have access to this.', code: 'forbidden' }) });
		}
		await held.promise;
		return route.continue();
	};
	await page.route((url) => url.pathname.startsWith('/api/') && pattern.test(url.pathname), handler);
	const engagementId = reach.engagements.get(pane === 'doula-fees' ? 'Morgan Grier' : 'Millie Boyd')!;
	const hash = pane === 'record' ? '' : `#${pane}`;
	try {
		await page.goto(`${baseUrl}/practices/${reach.practiceId}/engagements/${engagementId}${hash}`);
		await page.waitForSelector(pane === 'record' ? 'header' : 'h1', { timeout: 20_000 });
		await page.waitForTimeout(mode === 'loading' ? 1500 : 2500);
		await didFinish(page.waitForLoadState('networkidle', { timeout: 1500 }));
		await shoot(page, { reader: 'owner', state: mode, pane, theme: 'dark', width: 375 });
	} catch (error) {
		notes.push({ reader: 'owner', state: mode, what: `${pane}: ${String(error).slice(0, 120)}` });
	}
	held.resolve();
	await context.close();
}

async function runPool(jobs: readonly (() => Promise<void>)[]) {
	const queue = [...jobs];
	const worker = async () => {
		for (let job = queue.shift(); job; job = queue.shift()) await job();
	};
	await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

const browser = await chromium.launch();
try {
	const reaches = await Promise.all(READERS.map(async (reader) => ({ reader, reach: await reachOf(reader) })));
	const jobs: (() => Promise<void>)[] = [];
	if (only !== 'unread') {
		for (const { reader, reach } of reaches) {
			for (const theme of THEMES) {
				for (const width of WIDTHS) jobs.push(() => walkReader(browser, reader, reach, theme, width));
			}
		}
	}
	const owner = defined(reaches[0]).reach;
	if (!only || only === 'unread') {
		for (const mode of ['loading', 'refused'] as const) {
			for (const { pane, pattern } of PANE_READS) jobs.push(() => walkUnreadPane(browser, owner, mode, pane, pattern));
		}
	}
	await runPool(jobs);
} finally {
	await browser.close();
	await Bun.write(
		`${outputDirectory}/overflow${only ? '-redo' : ''}.json`,
		JSON.stringify({ shots: shots.length, overflowing: shots.filter((shot) => shot.isOverflowing), notes, all: shots }, undefined, '\t')
	);
}
console.log(`${shots.length} measured, ${shots.filter((shot) => shot.file).length} images, ${shots.filter((shot) => shot.isOverflowing).length} overflowing, ${notes.length} notes: ${outputDirectory}`);
