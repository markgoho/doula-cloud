// bun scripts/climb-evidence/reads.ts <base URL> <output dir> [sections, e.g. 1,4,9]
// Machine-read evidence for a blind grading round of the Engagement record.
// Reads only: every non-GET /api/ request from a browser context is aborted.
/* eslint-disable unicorn/no-null -- the evidence JSON records an absent reading as null, and undefined would drop the key */
/* eslint-disable unicorn/prefer-dom-node-text-content -- innerText reads what a person sees; textContent reads hidden text too */
/* eslint-disable unicorn-js/consistent-function-scoping -- a helper used inside page.evaluate must stay inside its callback, which runs in the browser */
import { readJson } from '../../src/lib/readJson';
import { chromium, request, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { signIn } from '../../e2e/auth';
import { bffPath, bffUrl } from '../../e2e/bffUrl';
import { API_URL } from '../../e2e/ports';
import { send, signInWithPassword } from '../seedThroughBff';

function textOf(value: unknown): string {
	if (value === undefined || value === null) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return JSON.stringify(value);
}

const [baseUrl, outputDirectory, onlyArgument] = process.argv.slice(2);
if (!baseUrl || !outputDirectory) throw new Error('usage: bun reads.ts <base URL> <output dir> [sections]');
const ONLY = onlyArgument ? new Set(onlyArgument.split(',').map(Number)) : undefined;
await Bun.$`mkdir -p ${outputDirectory}/shots`;

const EMAIL = {
	renata: 'renata.alvarez@sim.doula.cloud',
	dee: 'dee.whitlock@sim.doula.cloud',
	priya: 'priya.raman@sim.doula.cloud',
	lena: 'lena.vasquez@sim.doula.cloud'
} as const;
type Who = keyof typeof EMAIL;

const CAMILLE = 'Millie Boyd';
const STATES = [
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
const NAMES = [...new Set([...STATES.map((s) => s.client), 'Talia Brandt', 'Tessa Moreau'])];

const PANE_READS = [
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
	{ pane: 'activity', pattern: /\/practices\/[^/]+\/activity$/ },
	{ pane: 'details', pattern: /\/clients\/[^/?]+$/ }
];

// Pane heading -> named Client (rubric 6c, notes (e)).
const PANE_CLIENT: Record<string, string> = {
	'On call': CAMILLE,
	'Birth outcome': CAMILLE,
	Contract: 'Grace Whitfield',
	Visits: CAMILLE,
	'Care Plan': CAMILLE,
	'Birth Plan': CAMILLE,
	Invoices: 'Imani Brooks',
	Offers: 'Tamsin Reyes',
	'Doula fees': 'Reese Bishop',
	Messages: CAMILLE,
	Activity: CAMILLE,
	Details: CAMILLE
};

const MONEY = /amount|cents|fee|price|total|owed|paid|balance|billed|currency|payout|rate\b|deposit/i;

interface Reach {
	who: Who;
	practiceId: string;
	cookie: string;
	engagements: Map<string, string>;
	clientIds: Map<string, string>;
}

interface Stop {
	name: string;
	outline?: string;
	boxShadow?: string;
	focusVisible?: boolean;
}
interface RolesReading {
	a: unknown[];
	b: unknown[];
	c: Record<string, unknown>;
	d?: unknown;
	e?: unknown;
}

const readsFile = Bun.file(`${outputDirectory}/reads.json`);
const results: Record<string, unknown> = (await readsFile.exists()) ? await readJson<Record<string, unknown>>(readsFile) : {};
const notGathered: string[] = [];

async function reachOf(who: Who): Promise<Reach> {
	const context = await request.newContext();
	try {
		const idToken = await signInWithPassword(context, EMAIL[who]);
		if (idToken === undefined) throw new Error(`${who}: no account`);
		const headers = await signIn(context, API_URL, idToken);
		const { memberships } = await send(context, 'GET /api/staff/session', {}, headers);
		const practiceId = memberships.find((m) => m.practiceName.startsWith('Rooted'))!.practiceId;
		const clients = new Map<string, string>();
		let cursor = '';
		do {
			const page = await send(context, 'POST /api/practices/{practiceId}/clients/list', { practiceId }, headers, { cursor });
			for (const item of page.items) clients.set(item.name, item.clientId);
			cursor = page.nextCursor ?? '';
		} while (cursor);
		const engagements = new Map<string, string>();
		for (const name of NAMES) {
			const clientId = clients.get(name);
			if (!clientId) continue;
			try {
				const detail = await send(context, 'GET /api/practices/{practiceId}/clients/{clientId}', { practiceId, clientId }, headers);
				if ('engagements' in detail && detail.engagements[0]) engagements.set(name, detail.engagements[0].engagementId);
			} catch {
				/*
				refused for this reader
				*/
			}
		}
		return { who, practiceId, cookie: headers.Cookie.replace(/^__session=/, '').split(';', 1).join(''), engagements, clientIds: clients };
	} finally {
		await context.dispose();
	}
}

const aborted: string[] = [];
async function newContext(browser: Browser, reach: Reach, width: number, height: number): Promise<BrowserContext> {
	const context = await browser.newContext({ viewport: { width, height }, colorScheme: 'light' });
	await context.addCookies([{ name: '__session', value: reach.cookie, url: baseUrl, httpOnly: true, secure: false, sameSite: 'Lax' }]);
	// HARD RULE: nothing but GET reaches /api/.
	await context.route(
		(url) => url.pathname.startsWith('/api/'),
		(route) => {
			if (route.request().method() === 'GET' || route.request().method() === 'HEAD') return route.fallback();
			aborted.push(`${reach.who} ${route.request().method()} ${new URL(route.request().url()).pathname}`);
			return route.abort();
		}
	);
	return context;
}

function addressOf(reach: Reach, engagementId: string, hash = '') {
	return `${baseUrl}/practices/${reach.practiceId}/engagements/${engagementId}${hash ? `#${hash}` : ''}`;
}

async function quiet(work: Promise<unknown>) {
	try {
		await work;
		return true;
	} catch {
		return false;
	}
}

async function settle(page: Page) {
	await quiet(page.waitForLoadState('networkidle', { timeout: 2500 }));
	await page.waitForTimeout(250);
}

async function open(page: Page, url: string) {
	await page.goto(url);
	await quiet(page.waitForSelector('.record-panels li.row a', { timeout: 20_000 }));
	await settle(page);
}

function nameFromSnapshot(snapshot: string) {
	const match = snapshot.match(/^- \w+ "((?:[^"\\]|\\.)*)"/);
	return match ? match[1] : snapshot.split('\n', 1)[0];
}

async function accessibleName(page: Page, selector: string, index = 0) {
	const locator = page.locator(selector).nth(index);
	if ((await locator.count()) === 0) return;
	const ok = await quiet(locator.ariaSnapshot({ timeout: 2000 }));
	return nameFromSnapshot(ok ? await locator.ariaSnapshot({ timeout: 2000 }) : '');
}

async function lines(page: Page) {
	const base = await page.locator('.record-panels li.row a').evaluateAll((links) =>
		links.map((link) => {
			const tone = (link.closest('li.row') as HTMLElement | null)?.dataset.tone;
			const r = link.getBoundingClientRect();
			return {
				text: (link as HTMLElement).innerText.trim().replaceAll(/\s+/g, ' '),
				href: link.getAttribute('href'),
				ariaLabel: link.getAttribute('aria-label'),
				current: link.getAttribute('aria-current'),
				mark: tone ? `${tone === 'error' ? 'warning-circle' : 'warning'} (${tone})` : null,
				bottom: Math.round(r.bottom),
				w: Math.round(r.width),
				h: Math.round(r.height)
			};
		})
	);
	const navSnapshot = (await page.locator('.record-panels').count()) ? await page.locator('.record-panels').ariaSnapshot() : '';
	const names = navSnapshot
		.matchAll(/- link "((?:[^"\\]|\\.)*)"/g)
		.map((m) => m[1])
		.toArray();
	return base.map((line, index) => ({ ...line, accessibleName: names.at(index) }));
}

async function header(page: Page) {
	const facts = await page.evaluate(() => {
		const strip = document.querySelector('.record-header .strip');
		const factList = strip
			? [...strip.querySelectorAll(':scope dl > div')].map((div) => ({
					label: (div.querySelector('dt'))?.innerText.trim(),
					value: (div.querySelector('dd'))?.innerText.trim().replaceAll(/\s+/g, ' '),
					acts: [...div.querySelectorAll('a, button')].map((a) => (a.getAttribute('aria-label') || (a as HTMLElement).innerText).trim())
				}))
			: null;
		const h1 = document.querySelector('h1') as HTMLElement | null;
		const nav = document.querySelector('.record-panels');
		const tel = [...document.querySelectorAll('a[href^="tel:"]')].map((a) => ({ href: a.getAttribute('href'), ariaLabel: a.getAttribute('aria-label'), text: (a as HTMLElement).innerText.trim() }));
		return {
			h1: h1?.innerText.trim(),
			navLabel: nav?.getAttribute('aria-label'),
			stripText: (document.querySelector('.record-header .status-line') as HTMLElement | null)?.innerText.trim().replaceAll(/\s+/g, ' '),
			facts: factList,
			tel
		};
	});
	const mainSnapshot = (await page.locator('main').count()) ? await page.locator('main').ariaSnapshot() : await page.locator('body').ariaSnapshot();
	const headings = mainSnapshot
		.matchAll(/heading "((?:[^"\\]|\\.)*)" \[level=(\d)\]/g)
		.map((m) => `h${m[2]} ${m[1]}`)
		.toArray();
	let telName: string | undefined;
	if (facts.tel.length > 0) telName = await accessibleName(page, 'a[href^="tel:"]');
	return { ...facts, telAccessibleName: telName, headings };
}

async function overflow(page: Page) {
	return page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
}

function stamp(key: string, value: unknown) {
	results[key] = value;
}

async function section(n: number, title: string, work: () => Promise<void>) {
	if (ONLY && !ONLY.has(n)) return;
	const started = Date.now();
	try {
		await work();
	} catch (error) {
		notGathered.push(`${n}. ${title}: ${String(error).slice(0, 300)}`);
	}
	console.log(`section ${n} done in ${Math.round((Date.now() - started) / 1000)}s`);
}

const browser = await chromium.launch();
const reach: Record<Who, Reach> = {} as Record<Who, Reach>;
for (const who of Object.keys(EMAIL) as Who[]) reach[who] = await reachOf(who);
const R = reach.renata;
stamp('ids', Object.fromEntries((Object.keys(reach) as Who[]).map((w) => [w, { practiceId: reach[w].practiceId, engagements: Object.fromEntries(reach[w].engagements) }])));

async function withPage<T>(who: Who, width: number, height: number, work: (page: Page, context: BrowserContext) => Promise<T>): Promise<T> {
	const context = await newContext(browser, reach[who], width, height);
	const page = await context.newPage();
	try {
		return await work(page, context);
	} finally {
		await context.close();
	}
}

// 1. 6a/T2, T8
await section(1, 'lines, h1, nav, strip, headings, call link', async () => {
	const out: unknown[] = [];
	for (const name of [CAMILLE, 'Imani Brooks', 'Tamsin Reyes', 'Odalys Reyes', 'Grace Whitfield', 'Talia Brandt']) {
		const id = R.engagements.get(name);
		if (!id) {
			out.push({ name, missing: true });
			continue;
		}
		out.push(await withPage('renata', 1280, 800, async (page) => {
			await open(page, addressOf(R, id));
			return { name, role: 'Renata', viewport: '1280x800', ...(await header(page)), lines: await lines(page) };
		}));
	}
	out.push(await withPage('renata', 375, 740, async (page) => {
		await open(page, addressOf(R, R.engagements.get(CAMILLE)!));
		return { name: CAMILLE, role: 'Renata', viewport: '375x740', ...(await header(page)), lines: await lines(page) };
	}));
	stamp('1', out);
});

// 2. 6d
await section(2, 'line order', async () => {
	const out: unknown[] = [];
	const runs: [Who, string][] = [
		...[CAMILLE, 'Grace Whitfield', 'Imani Brooks', 'Mira Castellanos', 'Jamie Bishop', 'Tamsin Reyes', 'Ingrid Larsen'].map((n) => ['renata', n] as [Who, string]),
		['priya', CAMILLE],
		['priya', 'Grace Whitfield']
	];
	for (const [who, name] of runs) {
		const id = reach[who].engagements.get(name) ?? (who === 'priya' ? undefined : R.engagements.get(name));
		if (!id) {
			out.push({ who, name, viewport: '1280x800', order: null, note: `not on ${who}'s Clients list` });
			continue;
		}
		out.push(await withPage(who, 1280, 800, async (page) => {
			await open(page, addressOf(reach[who], id));
			const ordered = await lines(page);
				return { who, name, viewport: '1280x800', order: ordered.map((l) => l.text) };
		}));
	}
	stamp('2', out);
});

// 3. 1b/2b
await section(3, 'strip', async () => {
	const out: unknown[] = [];
	const runs: [Who, string][] = [
		...[CAMILLE, 'Tamsin Reyes', 'Grace Whitfield', 'Imani Brooks', 'Mira Castellanos', 'Imogen Okafor'].map((n) => ['renata', n] as [Who, string]),
		['lena', 'Morgan Grier']
	];
	for (const [who, name] of runs) {
		const id = reach[who].engagements.get(name);
		if (!id) {
			out.push({ who, name, note: `not on ${who}'s Clients list` });
			continue;
		}
		out.push(await withPage(who, 1280, 800, async (page) => {
			await open(page, addressOf(reach[who], id));
			const h = await header(page);
			return { who, name, viewport: '1280x800', stripText: h.stripText, facts: h.facts };
		}));
	}
	stamp('3', out);
});

async function snapshotLoad(page: Page) {
	return page.evaluate(() => {
		const r = (element: Element | null) => (element ? Math.round(element.getBoundingClientRect().top) : null);
		const lis = document.querySelectorAll('nav:has(ul) li');
		const nav = document.querySelector('.split nav ul');
		const lastLine = document.querySelector('.split nav li:last-child');
		const openHeading = document.querySelector('.pane section[data-open] h2') ?? document.querySelector('.pane h2');
		return {
			h1: (document.querySelector('h1') as HTMLElement | null)?.innerText.trim() ?? null,
			titlePlaceholder: !!document.querySelector('.title-placeholder'),
			strip: !!document.querySelector('.record-header .strip'),
			stripPending: !!document.querySelector('.pending-facts'),
			linePlaceholders: document.querySelectorAll('.split nav .value-placeholder').length,
			lines: document.querySelectorAll('.record-panels li.row a').length,
			paneBars: document.querySelectorAll('.pane .loading-bars, .pane [aria-busy="true"], .pane .skeleton').length,
			marks: document.querySelectorAll('.record-panels li.row[data-tone]').length,
			listTop: r(nav),
			openPaneHeading: (openHeading as HTMLElement | null)?.innerText.trim() ?? null,
			openPaneHeadingTop: r(openHeading),
			lastLineBottom: lastLine ? Math.round(lastLine.getBoundingClientRect().bottom) : null,
			liCount: lis.length
		};
	});
}

// 4. 1a held
await section(4, 'held reads', async () => {
	const out: unknown[] = [];
	for (const [width, height] of [[1280, 800], [768, 1024], [375, 740], [320, 640]] as const) {
		for (const { pane, pattern } of PANE_READS) {
			out.push(await withPage('renata', width, height, async (page) => {
				const held = Promise.withResolvers<void>();
				let heldCount = 0;
				await page.route(
					(url) => url.pathname.startsWith('/api/') && pattern.test(url.pathname),
					async (route: Route) => {
						if (route.request().method() !== 'GET') return route.fallback();
						heldCount++;
						await held.promise;
						return route.fallback();
					}
				);
				const id = R.engagements.get(pane === 'doula-fees' ? 'Morgan Grier' : CAMILLE)!;
				const t0 = Date.now();
				await page.goto(addressOf(R, id, pane === 'record' ? '' : pane), { waitUntil: 'commit' });
				await page.waitForTimeout(300);
				const at300 = await snapshotLoad(page);
				await page.waitForTimeout(700);
				const at1000 = await snapshotLoad(page);
				await page.waitForTimeout(1000);
				const pending = await snapshotLoad(page);
				held.resolve();
				await settle(page);
				const landed = await snapshotLoad(page);
				return { pane, reading: 'cold load with the pane read held (1a: nothing moves more than 4px as it lands)', client: pane === 'doula-fees' ? 'Morgan Grier' : CAMILLE, role: 'Renata', viewport: `${width}x${height}`, heldRequests: heldCount, at300, at1000, at2000: pending, landed, msTotal: Date.now() - t0 };
			}));
		}
	}
	stamp('4', out);
});

async function paneText(page: Page) {
	return page.evaluate(() => {
		const s = document.querySelector('.pane section[data-open]') as HTMLElement | null;
		return s ? { id: s.id, text: s.innerText.trim().replaceAll(/\n+/g, ' | ') } : null;
	});
}

// 5. T10 refused
await section(5, 'refused reads', async () => {
	const out: unknown[] = [];
	for (const [width, height] of [[1280, 800], [768, 1024], [375, 740], [320, 640]] as const) {
		for (const { pane, pattern } of PANE_READS) {
			out.push(await withPage('renata', width, height, async (page) => {
				const statuses: string[] = [];
				page.on('response', (r) => {
					const u = new URL(r.url());
					if (u.pathname.startsWith('/api/')) statuses.push(`${r.status()} ${u.pathname}`);
				});
				await page.route(
					(url) => url.pathname.startsWith('/api/') && pattern.test(url.pathname),
					(route: Route) => {
						if (route.request().method() !== 'GET') return route.fallback();
						return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'You do not have access to this.', code: 'forbidden' }) });
					}
				);
				const id = R.engagements.get(pane === 'doula-fees' ? 'Morgan Grier' : CAMILLE)!;
				const paneHash = pane === 'record' ? '' : pane;
				await page.goto(addressOf(R, id, paneHash));
				await page.waitForTimeout(2500);
				await settle(page);
				const reading: Record<string, unknown> = { pane, client: pane === 'doula-fees' ? 'Morgan Grier' : CAMILLE, role: 'Renata', viewport: `${width}x${height}` };
				if (pane === 'record') {
					reading.pageText = await page.evaluate(() => (document.querySelector('main') ?? document.body).innerText.trim().replaceAll(/\n+/g, ' | '));
					reading.links = await page.evaluate(() => [...(document.querySelector('main') ?? document.body).querySelectorAll('a, button')].map((a) => `${a.tagName.toLowerCase()} "${(a.getAttribute('aria-label') || (a as HTMLElement).innerText).trim()}" ${a.getAttribute('href') ?? ''}`));
					reading.statuses = statuses;
					return reading;
				}
				const all = await lines(page);
				const own = all.find((l) => l.href === `#${pane}`);
				reading.openPane = await paneText(page);
				reading.tryAgainInPane = await page.locator('.pane section[data-open] button', { hasText: 'Try again' }).count();
				reading.tryAgainOnPage = await page.locator('button', { hasText: 'Try again' }).count();
				reading.line = own ?? null;
				reading.otherLines = all.filter((l) => l !== own).map((l) => `${l.accessibleName ?? l.text}${l.mark ? ` [${l.mark}]` : ''}`);
				if (pane === 'on-call') {
						const onCallHeader = await header(page);
						reading.header = onCallHeader.stripText;
					}
				// one other pane
				const other = all.find((l) => l.href !== `#${pane}` && l.href !== '#on-call') ?? all.at(0);
				if (other) {
					if (width < 600) {
						await quiet(page.goto(addressOf(R, id)));
						await quiet(page.waitForSelector('.record-panels li.row a', { timeout: 10_000 }));
					}
					await quiet(page.locator(`.record-panels a[href="${other.href}"]`).click({ timeout: 5000 }));
					await settle(page);
					const t = await paneText(page);
					reading.otherPane = t ? { id: t.id, text: t.text.slice(0, 300) } : null;
				}
				reading.statuses = statuses.filter((s) => !s.startsWith('200'));
				if (pane === 'details' && width === 375) await page.screenshot({ path: `${outputDirectory}/shots/t10-refused-details-375.png`, fullPage: true });
				return reading;
			}));
		}
	}
	stamp('5', out);
});

// 6. 1d numbers
await section(6, 'numbers', async () => {
	const out: unknown[] = [];
	await Bun.$`mkdir -p ${outputDirectory}/responses`;
	for (const name of [CAMILLE, 'Morgan Calloway', 'Imani Brooks', 'Morgan Grier']) {
		out.push(await withPage('renata', 1280, 800, async (page) => {
			const bodies: Record<string, unknown> = {};
			const files: Record<string, string> = {};
			page.on('response', async (r) => {
				const u = new URL(r.url());
				if (!/\/engagements\/[^/]+(\/visits|\/contract\/invoices|\/messages|\/contract)?$/.test(u.pathname)) return;
				try {
					const body = (await r.json()) as unknown;
					const key = `${r.status()} ${u.pathname}${u.search}`;
					bodies[key] = body;
					const file = `responses/${name.replaceAll(' ', '-')}${u.pathname.replace(/^.*\/engagements\/[^/]+/, '').replaceAll('/', '_') || '_record'}${u.search ? '_query' : ''}.json`;
					files[key] = file;
					await Bun.write(`${outputDirectory}/${file}`, JSON.stringify(body, undefined, '\t'));
				} catch {
					/*
					no body
					*/
				}
			});
			const id = R.engagements.get(name)!;
			await open(page, addressOf(R, id));
			const stripReading = await header(page);
			const lineReadings = await lines(page);
			const drawn: Record<string, unknown> = { strip: stripReading.facts, lines: lineReadings.map((l) => l.accessibleName ?? l.text) };
			for (const line of ['Visits', 'Invoices', 'Messages']) {
				const link = page.locator('.record-panels li.row a', { hasText: new RegExp(`^${line}$`) });
				if (await link.count()) {
					await link.first().click();
					await settle(page);
					const drawnPane = await paneText(page);
					drawn[line] = drawnPane?.text.slice(0, 1500);
				}
			}
			const pick = (suffix: string) => Object.entries(bodies).find(([key]) => key.endsWith(suffix) && key.startsWith('200'))?.[1] as Record<string, unknown> | undefined;
			const visitsRead = pick('/visits');
			const invoicesRead = pick('/contract/invoices');
			const contractRead = pick('/contract');
			const recordRead = Object.entries(bodies).find(([key]) => /\/engagements\/[^/]+$/.test(key))?.[1] as Record<string, unknown> | undefined;
			const items = (invoicesRead?.items as { status?: string; amountCents?: number; daysOverdue?: number }[] | undefined) ?? [];
			const money = (text: unknown, label: string) => new RegExp(String.raw`${label}\s*\|?\s*(\$[\d,]+\.\d{2})`).exec(textOf(text))?.[1] ?? null;
			const invoicesText = drawn.Invoices;
			const pairs = {
				visitsComingUpFirst: { drawn: textOf(drawn.Visits).slice(0, 200), response: (visitsRead?.upcoming as { scheduledAt?: string }[] | undefined)?.[0]?.scheduledAt ?? null },
				visitsLine: { drawn: lineReadings.find((l) => l.text.includes('Visits'))?.accessibleName ?? null, response: (visitsRead?.upcoming as { scheduledAt?: string }[] | undefined)?.[0]?.scheduledAt ?? null },
				owed: { drawn: money(invoicesText, 'Owed'), response: { invoiceItems: items.map((item) => ({ status: item.status, amountCents: item.amountCents })) } },
				billed: { drawn: money(invoicesText, 'Billed'), response: { contractAmountCents: contractRead?.amountCents ?? null, invoiceItems: items.length } },
				notBilledYet: { drawn: money(invoicesText, 'Left to bill'), response: { contractAmountCents: contractRead?.amountCents ?? null, hasUnbilled: invoicesRead?.hasUnbilled ?? null } },
				weeks: { drawn: stripReading.facts, response: { dueDate: recordRead?.dueDate ?? null, todayInThePracticeZone: new Date().toISOString() } },
				overdueLine: { drawn: lineReadings.find((l) => l.text.includes('Invoices'))?.accessibleName ?? null, response: items.map((item) => ({ status: item.status, daysOverdue: item.daysOverdue })) }
			};
			return { name, role: 'Renata', viewport: '1280x800', responseFiles: files, responses: bodies, drawn, pairs };
		}));
	}
	stamp('6', out);
});

// 7. 1e console, overflow
await section(7, 'states console and overflow', async () => {
	const out: unknown[] = [];
	for (const [width, height] of [[1280, 800], [768, 1024], [375, 740], [320, 640]] as const) {
		for (const { state, client } of STATES) {
			const id = R.engagements.get(client);
			out.push(id ? await withPage('renata', width, height, async (page) => {
				const errors: string[] = [];
				page.on('console', (m) => {
					if (m.type() === 'error') errors.push(`console: ${m.text()}`);
				});
				page.on('pageerror', (error) => {
						errors.push(`pageerror: ${error.message}`);
					});
				await open(page, addressOf(R, id));
				return { state, client, role: 'Renata', viewport: `${width}x${height}`, errors, ...(await overflow(page)) };
			}) : { state, client, viewport: `${width}x${height}`, note: 'not found' });
		}
	}
	stamp('7', out);
});

// 8. layout per pane
await section(8, 'layout per pane', async () => {
	const out: unknown[] = [];
	const id = R.engagements.get(CAMILLE)!;
	for (const [width, height] of [[1440, 900], [1280, 800]] as const) {
		out.push(...(await withPage('renata', width, height, async (page) => {
			await open(page, addressOf(R, id));
			const layoutLines = await lines(page);
				const hrefs = layoutLines.map((l) => ({ href: l.href, text: l.text }));
			const rows: unknown[] = [];
			for (const { href, text } of hrefs) {
				await page.evaluate(() => window.scrollTo(0, 0));
				await page.waitForTimeout(100);
				await page.locator(`.record-panels a[href="${href}"]`).click();
				await page.waitForTimeout(600);
				rows.push({
					line: text,
					role: 'Renata',
					viewport: `${width}x${height}`,
					...(await page.evaluate(() => {
						const rect = (element: Element | null) => {
							if (!element) return null;
							const b = element.getBoundingClientRect();
							return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), width: Math.round(b.width), height: Math.round(b.height) };
						};
						const pane = document.querySelector('.pane') as HTMLElement;
						const openSection = document.querySelector('.pane section[data-open]') as HTMLElement | null;
						const probe = document.createElement('div');
						probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:var(--measure)';
						pane.append(probe);
						const measure = Math.round(probe.getBoundingClientRect().width);
						probe.remove();
						const stack = openSection?.querySelector(':scope > stack-l');
						const blocks = stack
							? [...stack.children].map((c) => ({ tag: `${c.tagName.toLowerCase()}${c.className && typeof c.className === 'string' ? `.${c.className.split(' ', 1)[0]}` : ''}`, width: Math.round(c.getBoundingClientRect().width) }))
							: [];
						const firstRow = openSection?.querySelector(':scope tr:nth-child(1), :scope li, :scope dl > div, :scope article, :scope p');
						const table = openSection?.querySelector('table') as HTMLTableElement | null;
						let tableReading = null;
						if (table) {
							const w = table.getBoundingClientRect().width;
							const old = table.style.width;
							table.style.width = 'max-content';
							const mc = table.getBoundingClientRect().width;
							table.style.width = old;
							tableReading = { width: Math.round(w), maxContent: Math.round(mc), wrapperClientWidth: table.parentElement?.clientWidth };
						}
						const stripElement = openSection?.querySelector('.strip') ?? null;
						let stripReading = null;
						if (stripElement) {
							const label = stripElement.querySelector('dt');
							const range = document.createRange();
							if (label) range.selectNodeContents(label);
							const stripBox = stripElement.getBoundingClientRect();
							stripReading = {
								left: Math.round(stripBox.left),
								right: Math.round(stripBox.right),
								firstLabelTextLeft: label ? Math.round(range.getBoundingClientRect().left) : null,
								tableRight: table ? Math.round(table.getBoundingClientRect().right) : null
							};
						}
						const nav = document.querySelector('.split nav');
						const navR = nav?.getBoundingClientRect();
						const paneR = pane.getBoundingClientRect();
						return {
							scrollY: Math.round(window.scrollY),
							h1: rect(document.querySelector('h1')),
							paneHeading: rect(openSection?.querySelector('h2') ?? null),
							firstLineBottom: rect(document.querySelector('.record-panels li.row a'))?.bottom,
							firstRowInPane: rect(firstRow ?? null),
							paneWidth: Math.round(paneR.width),
							measurePx: measure,
							blocks,
							documentHeight: document.documentElement.scrollHeight,
							listBottom: rect(document.querySelector('.split nav ul'))?.bottom,
							table: tableReading,
							strip: stripReading,
							paneLeft: Math.round(paneR.left),
							sideBySide: navR ? navR.right <= paneR.left + 1 && navR.top < paneR.bottom && paneR.top < navR.bottom : null
						};
					}))
				});
			}
			return rows;
		})));
	}
	const split: unknown[] = [];
	await withPage('renata', 1440, 900, async (page) => {
		await open(page, addressOf(R, id));
		for (const w of [1440, 1280, 768, 640, 375, 320]) {
			await page.setViewportSize({ width: w, height: w === 640 ? 400 : 800 });
			await page.waitForTimeout(300);
			split.push({
				viewport: w === 640 ? '640x400 (200% zoom at 1280x800)' : `${w}x800`,
				...(await page.evaluate(() => {
					const s = document.querySelector('.split') as HTMLElement | null;
					const probe = document.createElement('div');
					probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:50rem';
					document.body.append(probe);
					const rem50 = probe.getBoundingClientRect().width;
					probe.remove();
					return { splitInlineSize: s ? Math.round(s.getBoundingClientRect().width) : null, fiftyRemPx: rem50 };
				}))
			});
		}
	});
	stamp('8', { panes: out, split });
});

// 9. 4h small screens
await section(9, 'per pane 375 and 320', async () => {
	const out: unknown[] = [];
	for (const [width, height] of [[375, 740], [320, 640]] as const) {
		for (const [heading, client] of [['(header and list)', CAMILLE], ...Object.entries(PANE_CLIENT)] as [string, string][]) {
			const id = R.engagements.get(client);
			out.push(id ? await withPage('renata', width, height, async (page) => {
				await open(page, addressOf(R, id));
				let isOpened = heading === '(header and list)';
				if (!isOpened) {
					const link = page.locator('.record-panels li.row a', { hasText: new RegExp(`^${heading}$`) });
					if (await link.count()) {
						await link.first().click();
						await settle(page);
						isOpened = true;
					}
				}
				if (!isOpened) return { heading, client, viewport: `${width}x${height}`, note: 'no such line on this record' };
				const facts = await page.evaluate(() => {
					const root = document.documentElement;
					const textOverflow: string[] = [];
					for (const element of document.querySelectorAll('main *')) {
						const h = element as HTMLElement;
						if (h.scrollWidth > h.clientWidth + 0 && h.clientWidth > 0 && h.innerText.trim()) {
							const cs = getComputedStyle(h);
							if (cs.overflowX === 'visible' && h.scrollWidth <= h.clientWidth) continue;
							textOverflow.push(`${h.tagName.toLowerCase()}${typeof h.className === 'string' && h.className ? `.${h.className.split(' ', 1)[0]}` : ''} sw=${h.scrollWidth} cw=${h.clientWidth} "${h.innerText.trim().replaceAll(/\s+/g, ' ').slice(0, 50)}"`);
						}
					}
					const small: string[] = [];
					const smallDetail: { tag: string; size: string; html: string; pane: string | null; isVisible: boolean }[] = [];
					for (const element of document.querySelectorAll('a, button, [role="button"], summary, input, select, textarea')) {
						const b = element.getBoundingClientRect();
						if (b.width === 0 || b.height === 0) continue;
						if (b.width < 44 || b.height < 44) {
							small.push(`${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') || (element as HTMLElement).innerText || element.getAttribute('title') || '').trim().replaceAll(/\s+/g, ' ').slice(0, 60)}" ${Math.round(b.width)}x${Math.round(b.height)}`);
							smallDetail.push({ tag: element.tagName.toLowerCase(), size: `${Math.round(b.width)}x${Math.round(b.height)}`, html: element.outerHTML.slice(0, 200), pane: element.closest('section[id]')?.id ?? null, isVisible: element.checkVisibility() });
						}
					}
					const emptySummaries = [...document.querySelectorAll('summary')]
						.filter((element) => !(element).innerText.trim() && !element.getAttribute('aria-label'))
						.map((element) => ({ html: element.outerHTML.slice(0, 200), pane: element.closest('section[id]')?.id ?? null, isVisible: element.checkVisibility() }));
					return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, textOverflow, small, smallDetail, emptySummaries };
				});
				return { heading, client, role: 'Renata', viewport: `${width}x${height}`, ...facts };
			}) : { heading, client, note: 'not found' });
		}
	}
	stamp('9', out);
});

async function controlsAboveFold(page: Page) {
	return page.evaluate(() => {
		const fold = window.innerHeight;
		const out: string[] = [];
		for (const element of document.querySelectorAll('a, button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')) {
			const b = element.getBoundingClientRect();
			if (b.width === 0 || b.height === 0 || b.top >= fold) continue;
			out.push(`${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') || (element as HTMLElement).innerText || '').trim().replaceAll(/\s+/g, ' ').slice(0, 60)}" top=${Math.round(b.top)}`);
		}
		return out;
	});
}

async function tabStops(page: Page, count: number, stopAfter?: string) {
	const stops: Stop[] = [];
	let after = -1;
	for (let index = 0; index < count; index++) {
		await page.keyboard.press('Tab');
		await page.waitForTimeout(60);
		const stop = await page.evaluate(() => {
			const element = document.activeElement as HTMLElement | null;
			if (!element || element === document.body) return { name: '(body)' };
			const cs = getComputedStyle(element);
			return {
				name: `${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') || element.innerText || element.getAttribute('title') || '').trim().replaceAll(/\s+/g, ' ').slice(0, 60)}"`,
				outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
				boxShadow: cs.boxShadow === 'none' ? undefined : cs.boxShadow,
				focusVisible: element.matches(':focus-visible')
			};
		});
		stops.push(stop);
		if (stopAfter && stop.name.includes(stopAfter) && after < 0) after = index;
		if (after >= 0 && index >= after + 2) break;
	}
	return stops;
}

async function responsesWithMoney(page: Page, sink: unknown[]) {
	page.on('response', async (r) => {
		const u = new URL(r.url());
		if (!u.pathname.startsWith('/api/')) return;
		const entry: Record<string, unknown> = { status: r.status(), url: `${u.pathname}${u.search}` };
		try {
			const text = await r.text();
			entry.bodyBytes = text.length;
			const keys = new Set<string>();
			const walk = (v: unknown): void => {
				if (Array.isArray(v)) {
					for (const item of v) walk(item);
				} else if (typeof v === 'object' && v !== null)
					for (const [k, x] of Object.entries(v)) {
						if (MONEY.test(k)) keys.add(k);
						walk(x);
					}
			};
			try {
				walk(JSON.parse(text));
			} catch {
				/*
				not json
				*/
			}
			entry.moneyFields = [...keys];
			if (r.status() >= 400 || text.length < 400) entry.body = text.slice(0, 400);
		} catch {
			/*
			no body
			*/
		}
		sink.push(entry);
	});
}

async function everyPane(page: Page) {
	const all = await lines(page);
	const panes: unknown[] = [];
	for (const l of all) {
		await quiet(page.locator(`.record-panels a[href="${l.href}"]`).click({ timeout: 5000 }));
		await settle(page);
		const paneReading = await paneText(page);
			panes.push({ line: l.accessibleName ?? l.text, text: paneReading?.text.slice(0, 2000) });
		if ((page.viewportSize()?.width ?? 1280) < 700) {
			await quiet(page.goBack());
			await quiet(page.waitForSelector('.record-panels li.row a', { timeout: 5000 }));
		}
	}
	return { lines: all.map((l) => `${l.accessibleName ?? l.text}${l.mark ? ` [${l.mark}]` : ''}`), panes };
}

// 10. roles
await section(10, 'roles', async () => {
	const P = reach.priya;
	const priyaCamille = P.engagements.get(CAMILLE);
	const out: RolesReading = { a: [], b: [], c: {} };
	// (a)
	for (const [width, height] of [[375, 740], [320, 640]] as const) {
		if (!priyaCamille) break;
		out.a.push(await withPage('priya', width, height, async (page) => {
			await open(page, addressOf(P, priyaCamille));
			if (width === 375) await page.screenshot({ path: `${outputDirectory}/shots/priya-first-screen-375.png` });
			const headerBottoms = await page.evaluate(() =>
				[...document.querySelectorAll('.record-header > *, .record-header cluster-l > *')].map((element) => {
					const b = element.getBoundingClientRect();
					return `${element.tagName.toLowerCase()}${typeof element.className === 'string' && element.className ? `.${element.className.split(' ', 1)[0]}` : ''} "${(element as HTMLElement).innerText.trim().replaceAll(/\s+/g, ' ').slice(0, 50)}" bottom=${Math.round(b.bottom)}`;
				})
			);
			const ls = await lines(page);
			return { role: 'Priya', viewport: `${width}x${height}`, fold: height, headerBottoms, lines: ls.map((l) => `${l.accessibleName ?? l.text} bottom=${l.bottom} ${l.bottom <= height ? 'above' : 'below'}`), lineCount: ls.length, controlsAboveFold: await controlsAboveFold(page) };
		}));
	}
	if (priyaCamille)
		out.a.push(await withPage('priya', 1280, 800, async (page) => {
			await open(page, addressOf(P, priyaCamille));
			return { role: 'Priya', viewport: '1280x800', listBottom: await page.evaluate(() => Math.round(document.querySelector('.split nav ul')!.getBoundingClientRect().bottom)) };
		}));
	// (b)
	for (const who of ['renata', 'priya'] as Who[]) {
		const id = reach[who].engagements.get(CAMILLE);
		if (!id) continue;
		out.b.push(await withPage(who, 1280, 800, async (page) => {
			await open(page, addressOf(reach[who], id));
			await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
			await page.mouse.click(1, 1);
			const fromTop = await tabStops(page, 60, 'Birth Plan');
			await page.goto(addressOf(reach[who], id));
			await quiet(page.waitForSelector('.record-panels li.row a', { timeout: 20_000 }));
			await settle(page);
			await page.keyboard.press('Tab');
			const first = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText.trim());
			await page.keyboard.press('Enter');
			await page.waitForTimeout(200);
			const afterSkip = await tabStops(page, 10);
			return { who, viewport: '1280x800', fromTop, firstStopBeforeEnter: first, afterSkip };
		}));
	}
	// (c) Lena
	const L = reach.lena;
	const lenaMorgan = L.engagements.get('Morgan Grier');
	out.c.lenaEngagements = Object.fromEntries(L.engagements);
	if (lenaMorgan) {
		out.c.morganGrier = await withPage('lena', 1280, 800, async (page) => {
			const responses: unknown[] = [];
			await responsesWithMoney(page, responses);
			await open(page, addressOf(L, lenaMorgan));
			const h = await header(page);
			const walk = await everyPane(page);
			const fee = page.locator('.record-panels li.row a', { hasText: /^Doula fees$/ });
			if (await fee.count()) {
				await fee.first().click();
				await settle(page);
				await page.screenshot({ path: `${outputDirectory}/shots/lena-doula-fees-1280.png`, fullPage: true });
			}
			return { role: 'Lena', viewport: '1280x800', strip: h.stripText, ...walk, responses };
		});
	}
	const camilleId = R.engagements.get(CAMILLE)!;
	out.c.camille = await withPage('lena', 1280, 800, async (page, context) => {
		const responses: unknown[] = [];
		await responsesWithMoney(page, responses);
		await page.goto(addressOf(L, camilleId));
		await page.waitForTimeout(3000);
		await settle(page);
		const text = await page.evaluate(() => document.body.innerText.trim().replaceAll(/\n+/g, ' | '));
		const direct: unknown[] = [];
		const camillePath = bffPath('GET /api/practices/{practiceId}/engagements/{engagementId}', { practiceId: L.practiceId, engagementId: camilleId });
		const morgan = lenaMorgan ? { practiceId: L.practiceId, engagementId: lenaMorgan } : undefined;
		const targets = morgan
			? [
					bffPath('GET /api/practices/{practiceId}/engagements/{engagementId}/doula-fees', morgan),
					bffPath('GET /api/practices/{practiceId}/engagements/{engagementId}/offers', morgan),
					bffPath('GET /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices', morgan),
					camillePath
				]
			: [camillePath];
		for (const path of targets) {
			const r = await context.request.get(`${baseUrl}${path}`);
			const body = await r.text();
			direct.push({ path, status: r.status(), body: body.slice(0, 600) });
		}
		return { role: 'Lena', viewport: '1280x800', pageText: text.slice(0, 2000), responses, direct };
	});
	// (d) Priya responses
	if (priyaCamille)
		out.d = await withPage('priya', 1280, 800, async (page) => {
			const responses: unknown[] = [];
			await responsesWithMoney(page, responses);
			await open(page, addressOf(P, priyaCamille));
			const walk = await everyPane(page);
			return { role: 'Priya', viewport: '1280x800', lines: walk.lines, responses };
		});
	// (e) Dee
	const D = reach.dee;
	const deeCamille = D.engagements.get(CAMILLE);
	if (deeCamille)
		out.e = await withPage('dee', 1280, 800, async (page) => {
			await open(page, addressOf(D, deeCamille));
			const h = await header(page);
			const actions = await page.evaluate(() => [...document.querySelectorAll('.record-header a, .record-header button')].map((a) => `${a.tagName.toLowerCase()} "${(a.getAttribute('aria-label') || (a as HTMLElement).innerText).trim()}"`));
			const deeLines = await lines(page);
			return { role: 'Dee', viewport: '1280x800', strip: h.stripText, facts: h.facts, headerControls: actions, lines: deeLines.map((l) => `${l.accessibleName ?? l.text}${l.mark ? ` [${l.mark}]` : ''}`) };
		});
	stamp('10', out);
});

// 11. offline
await section(11, 'offline', async () => {
	const out: unknown[] = [];
	for (const who of ['priya', 'dee'] as Who[]) {
		const id = reach[who].engagements.get(CAMILLE);
		if (!id) {
			out.push({ who, note: 'Camille not on list' });
			continue;
		}
		out.push(await withPage(who, 375, 740, async (page, context) => {
			await open(page, addressOf(reach[who], id));
			const swControlled = await page.evaluate(() => 'serviceWorker' in navigator && !!navigator.serviceWorker.controller);
			for (const name of ['Birth Plan', 'Visits']) {
				const link = page.locator('.record-panels li.row a', { hasText: new RegExp(`^${name}$`) });
				if (await link.count()) {
					await link.first().click();
					await settle(page);
					await quiet(page.goBack());
					await quiet(page.waitForSelector('.record-panels li.row a', { timeout: 5000 }));
				}
			}
			await context.setOffline(true);
			const offlinePanes: unknown[] = [];
			const all = await lines(page);
			for (const l of all) {
				await quiet(page.locator(`.record-panels a[href="${l.href}"]`).click({ timeout: 5000 }));
				await page.waitForTimeout(1200);
				const offlinePane = await paneText(page);
				offlinePanes.push({ line: l.accessibleName ?? l.text, text: offlinePane?.text.slice(0, 800) });
				await quiet(page.goBack());
				await quiet(page.waitForSelector('.record-panels li.row a', { timeout: 5000 }));
			}
			const reloaded = await quiet(page.reload({ timeout: 10_000 }));
			await page.waitForTimeout(1500);
			let afterReload: string | undefined;
			try {
				afterReload = await page.evaluate(() => document.body.innerText.trim().replaceAll(/\n+/g, ' | ').slice(0, 800));
			} catch (error) {
				afterReload = `unreadable: ${String(error).slice(0, 100)}`;
			}
			await context.setOffline(false);
			return { who, viewport: '375x740', serviceWorkerControlled: swControlled, lines: all.map((l) => l.accessibleName ?? l.text), offlinePanes, reloadFinished: reloaded, afterReload };
		}));
	}
	stamp('11', out);
});

const SCHEMES = ['light', 'dark'] as const;

async function withScheme<T>(who: Who, width: number, height: number, scheme: (typeof SCHEMES)[number], work: (page: Page) => Promise<T>): Promise<T> {
	const themed = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
	await themed.addCookies([{ name: '__session', value: reach[who].cookie, url: baseUrl, httpOnly: true, secure: false, sameSite: 'Lax' }]);
	await themed.route(
		(url) => url.pathname.startsWith('/api/'),
		(route) => {
			if (route.request().method() === 'GET' || route.request().method() === 'HEAD') return route.fallback();
			aborted.push(`${who} ${route.request().method()} ${new URL(route.request().url()).pathname}`);
			return route.abort();
		}
	);
	try {
		return await work(await themed.newPage());
	} finally {
		await themed.close();
	}
}

type Screen = 'record' | 'client' | 'list';

// One role per row, each screen's selector for the same component, so a role is only ever compared with itself.
const ROLE_SELECTORS: Record<string, Partial<Record<Screen, string>>> = {
	'RecordFacts label (Invoices figures)': { record: '#invoices .strip dt' },
	'SummaryList key': { record: '#details dl .row > dt', client: 'main dl .row > dt', list: 'main dl .row > dt' },
	'secondary Button': { record: 'main button.secondary', client: 'main button.secondary', list: 'main :is(button, a).secondary' },
	'link Button': { record: 'main button.link', client: 'main button.link' },
	'body link: email or phone in a pane': { record: '#details a[href^="mailto:"], #details a[href^="tel:"]', client: 'main a[href^="mailto:"], main a[href^="tel:"]' },
	'body link: a row\'s own link in a list': { record: '#activity .log a[href]', client: '.log a[href]', list: 'main td a[href]' },
	'p in a pane or result line': { record: '.pane p', client: 'main p', list: 'main p' },
	'time in an ActivityLog entry or a DataTable cell': { record: '#activity .log time', client: '.log time', list: 'main td time, main table time' }
};

async function typeStyles(page: Page, found: Record<string, unknown>, screen: Screen) {
	const selectors = Object.fromEntries(Object.entries(ROLE_SELECTORS).flatMap(([role, bySelector]) => { const chosen = bySelector[screen]; return chosen === undefined ? [] : [[role, chosen]]; }));
	const fresh = await page.evaluate((chosen) => {
		const out: Record<string, unknown> = {};
		for (const [role, selector] of Object.entries(chosen)) {
			const element = [...document.querySelectorAll(selector)].find((candidate) => {
				const box = candidate.getBoundingClientRect();
				return box.width > 0 && box.height > 0 && (candidate as HTMLElement).innerText.trim().length > 1;
			}) as HTMLElement | undefined;
			if (!element) continue;
			const cs = getComputedStyle(element);
			out[role] = { text: element.innerText.trim().replaceAll(/\s+/g, ' ').slice(0, 40), tag: element.tagName.toLowerCase(), fontFamily: cs.fontFamily.slice(0, 60), fontSize: cs.fontSize, fontWeight: cs.fontWeight, lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing };
		}
		return out;
	}, selectors as Record<string, string>);
	for (const [role, style] of Object.entries(fresh)) found[role] ??= style;
}

const flat = (value: unknown) => {
	if (typeof value !== 'object' || value === null) return 'not drawn';
	const style = value as Record<'fontSize' | 'lineHeight' | 'fontWeight' | 'letterSpacing' | 'fontFamily', string>;
	return `${style.fontSize} / ${style.lineHeight}, ${style.fontWeight}, ls ${style.letterSpacing}, ${style.fontFamily.split(',', 1).join('')}`;
};

await section(12, 'craft C2', async () => {
	const readings: Record<string, Record<string, Record<string, unknown>>> = {};
	for (const scheme of SCHEMES) {
		await withScheme('renata', 1280, 800, scheme, async (page) => {
			const record: Record<string, unknown> = {};
			await open(page, addressOf(R, R.engagements.get(CAMILLE)!));
			await typeStyles(page, record, 'record');
			for (const pane of ['activity', 'visits', 'details', 'invoices']) {
				await quiet(page.locator(`.record-panels a[href="#${pane}"]`).click({ timeout: 4000 }));
				await settle(page);
				await typeStyles(page, record, 'record');
			}
			const clientRecord: Record<string, unknown> = {};
			await page.goto(`${baseUrl}/practices/${R.practiceId}/clients/${R.clientIds.get(CAMILLE)!}`);
			await quiet(page.waitForSelector('main h1', { timeout: 15_000 }));
			await settle(page);
			await typeStyles(page, clientRecord, 'client');
			for (const hash of ['details', 'activity']) {
				await quiet(page.locator(`a[href="#${hash}"]`).first().click({ timeout: 3000 }));
				await settle(page);
				await typeStyles(page, clientRecord, 'client');
			}
			const invoices: Record<string, unknown> = {};
			await page.goto(`${baseUrl}/practices/${R.practiceId}/invoices`);
			await quiet(page.waitForSelector('main h1', { timeout: 15_000 }));
			await settle(page);
			await typeStyles(page, invoices, 'list');
			readings[scheme] = { 'Engagement record (Millie Boyd)': record, 'Client record (Millie Boyd)': clientRecord, 'Invoices list': invoices };
		});
	}
	const rows: string[] = [];
	const differences: string[] = [];
	for (const scheme of SCHEMES) {
		rows.push(`\n**${scheme}** (one component per row; "not drawn" where that screen has none)\n\n| Role | Engagement record | Client record | Invoices list |\n| --- | --- | --- | --- |`);
		for (const role of Object.keys(ROLE_SELECTORS)) {
			const cells = Object.values(readings[scheme] ?? {}).map((screen) => flat(screen[role]));
			rows.push(`| ${role} | ${cells.join(' | ')} |`);
			const drawn = new Set(cells.filter((cell) => cell !== 'not drawn'));
			if (drawn.size > 1) differences.push(`${scheme}: ${role}: ${cells.join(' vs ')}`);
		}
	}
	stamp('12', { table: rows.join('\n'), differences, readings });
});

async function contrastOf(page: Page, selector: string) {
	return page.evaluate((sel) => {
		const element = document.querySelector(sel) as HTMLElement | null;
		if (!element) return null;
		const toRgba = (color: string) => {
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 1;
			const context = canvas.getContext('2d', { willReadFrequently: true })!;
			context.clearRect(0, 0, 1, 1);
			context.fillStyle = color;
			context.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = [...context.getImageData(0, 0, 1, 1).data] as [number, number, number, number]; // one RGBA pixel
			return { r, g, b, a: a / 255 };
		};
		const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
			const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
			return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
		};
		let surface = { r: 255, g: 255, b: 255, a: 1 };
		let node: HTMLElement | null = element;
		while (node) {
			const background = toRgba(getComputedStyle(node).backgroundColor);
			if (background.a > 0.99) {
				surface = background;
				break;
			}
			node = node.parentElement;
		}
		const cs = getComputedStyle(element);
		const ring = toRgba(cs.outlineColor);
		const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
		return {
			outlineStyle: cs.outlineStyle,
			outlineWidth: cs.outlineWidth,
			outlineOffset: cs.outlineOffset,
			outlineColor: cs.outlineColor,
			outlineRgb: `rgb(${ring.r} ${ring.g} ${ring.b})`,
			boxShadow: cs.boxShadow,
			surfaceRgb: `rgb(${surface.r} ${surface.g} ${surface.b})`,
			contrastRingToSurface: Math.round(ratio(luminance(ring), luminance(surface)) * 100) / 100,
			focusVisible: element.matches(':focus-visible')
		};
	}, selector);
}

async function tabTo(page: Page, isWanted: (name: string) => boolean) {
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
	await page.mouse.click(1, 1);
	for (let index = 0; index < 40; index++) {
		await page.keyboard.press('Tab');
		const name = await page.evaluate(() => {
			const element = document.activeElement as HTMLElement | null;
			element?.setAttribute('data-evidence-focus', '');
			return element ? (element.getAttribute('aria-label') || element.innerText || '').trim().replaceAll(/\s+/g, ' ').slice(0, 60) : '';
		});
		if (isWanted(name)) return name;
		await page.evaluate(() => document.activeElement?.removeAttribute('data-evidence-focus'));
	}
	return null;
}

await section(13, 'craft C3', async () => {
	const out: Record<string, unknown> = {};
	for (const scheme of SCHEMES) {
		out[scheme] = await withScheme('renata', 1280, 800, scheme, async (page) => {
			await open(page, addressOf(R, R.engagements.get(CAMILLE)!));
			const root = await page.evaluate(() => {
				const cs = getComputedStyle(document.documentElement);
				return { caretColor: cs.caretColor, scrollbarColor: cs.scrollbarColor, scrollbarWidth: cs.scrollbarWidth, scrollbarGutter: cs.scrollbarGutter };
			});
			await quiet(page.locator('.record-panels a[href="#messages"]').click({ timeout: 4000 }));
			await settle(page);
			const textareaCaret = await page.evaluate(() => {
				const area = document.querySelector('main textarea');
				return area ? getComputedStyle(area).caretColor : null;
			});
			await quiet(page.locator('.record-panels a[href="#activity"]').click({ timeout: 4000 }));
			await settle(page);
			const selection = await page.evaluate(() => {
				const paragraph = [...document.querySelectorAll('.pane p, .pane li')].find((element) => (element as HTMLElement).innerText.trim().length > 20 && element.getBoundingClientRect().height > 0) as HTMLElement | undefined;
				if (!paragraph) return null;
				const range = document.createRange();
				range.selectNodeContents(paragraph);
				const selected = getSelection()!;
				selected.removeAllRanges();
				selected.addRange(range);
				const box = paragraph.getBoundingClientRect();
				const pseudo = getComputedStyle(paragraph, '::selection');
				return { text: paragraph.innerText.trim().slice(0, 80), box: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: Math.min(box.width + 16, 1280), height: box.height + 16 }, color: pseudo.color, backgroundColor: pseudo.backgroundColor };
			});
			if (selection) await page.screenshot({ path: `${outputDirectory}/shots/c3-selection-${scheme}.png`, clip: selection.box });
			await page.evaluate(() => getSelection()?.removeAllRanges());
			const link = await page.evaluate(() => {
				const element = [...document.querySelectorAll('main a[href]:not(.line)')].find((a) => a.getBoundingClientRect().height > 0 && (a as HTMLElement).innerText.trim() !== '' && getComputedStyle(a).textDecorationLine.includes('underline')) as HTMLElement | undefined;
				if (!element) return null;
				const cs = getComputedStyle(element);
				return { text: element.innerText.trim().slice(0, 40), textUnderlineOffset: cs.textUnderlineOffset, textDecorationThickness: cs.textDecorationThickness, textDecorationLine: cs.textDecorationLine, fontSize: cs.fontSize };
			});
			await page.goto(addressOf(R, R.engagements.get(CAMILLE)!));
			await quiet(page.waitForSelector('.record-panels li.row a', { timeout: 20_000 }));
			await settle(page);
			const buttonName = await tabTo(page, (name) => name === 'Message the Client');
			const button = buttonName ? await contrastOf(page, '[data-evidence-focus]') : null;
			await page.evaluate(() => document.querySelector('[data-evidence-focus]')?.removeAttribute('data-evidence-focus'));
			const lineName = await tabTo(page, (name) => name.startsWith('Birth Plan'));
			const focusedLine = lineName ? await contrastOf(page, '[data-evidence-focus]') : null;
			if (lineName) await page.screenshot({ path: `${outputDirectory}/shots/c3-focus-line-${scheme}.png` });
			const underlines: Record<string, unknown> = {};
			const underlineOf = (selector: string, text?: RegExp) =>
				page.evaluate(
					([chosen, source]) => {
						const pattern = source ? new RegExp(source) : undefined;
						const element = [...document.querySelectorAll(chosen)].find((candidate) => candidate.getBoundingClientRect().height > 0 && (!pattern || pattern.test((candidate as HTMLElement).innerText))) as HTMLElement | undefined;
						if (!element) return null;
						const cs = getComputedStyle(element);
						return { text: element.innerText.trim().slice(0, 40), textUnderlineOffset: cs.textUnderlineOffset, textDecorationThickness: cs.textDecorationThickness };
					},
					[selector, text?.source] as const
				);
			underlines['End care (link Button)'] = await underlineOf('main button.link', /End care/);
			for (const [pane, label, selector] of [
				['visits', "a Visit's Change (link Button)", 'section#visits button.link']
			] as const) {
				await quiet(page.locator(`.record-panels a[href="#${pane}"]`).click({ timeout: 4000 }));
				await settle(page);
				underlines[label] = await underlineOf(selector);
			}
			return { ...root, underlines, textareaCaret, selection: selection && { text: selection.text, color: selection.color, backgroundColor: selection.backgroundColor }, link, focusedButton: { name: buttonName, ...button }, focusedLine: { name: lineName, ...focusedLine } };
		});
	}
	stamp('13', out);
});

await section(14, '1a warm', async () => {
	const out: unknown[] = [];
	const holds = [
		{ hold: 'every pane read held', matches: (path: string) => PANE_READS.some(({ pane, pattern }) => pane !== 'record' && pane !== 'details' && pattern.test(path)) },
		{ hold: "the record's own read held", matches: (path: string) => PANE_READS[0]!.pattern.test(path) },
		{ hold: 'visit-assignees alone held', matches: (path: string) => path.endsWith('/visit-assignees') }
	];
	for (const [width, height] of [[1280, 800], [768, 1024], [375, 740], [320, 640]] as const) {
		for (const { hold, matches } of holds) {
			out.push(await withPage('renata', width, height, async (page) => {
				const engagementId = R.engagements.get(CAMILLE)!;
				await open(page, addressOf(R, engagementId));
				await page.goto(`${baseUrl}/practices/${R.practiceId}/clients/${R.clientIds.get(CAMILLE)!}`);
				await quiet(page.waitForSelector('main a[href*="/engagements/"]', { timeout: 15_000 }));
				await settle(page);
				const released = Promise.withResolvers<void>();
				const heldPaths: string[] = [];
				let isArmed = false;
				await page.route(
					(url) => url.pathname.startsWith('/api/') && matches(url.pathname),
					async (route: Route) => {
						if (!isArmed || route.request().method() !== 'GET') return route.fallback();
						heldPaths.push(new URL(route.request().url()).pathname);
						await released.promise;
						return route.fallback();
					}
				);
				isArmed = true;
				await page.locator('main a[href*="/engagements/"]').first().evaluate((link) => (link as HTMLElement).click());
				await page.waitForTimeout(300);
				const at300 = { url: page.url(), ...(await snapshotLoad(page)) };
				await page.waitForTimeout(700);
				const at1000 = { url: page.url(), ...(await snapshotLoad(page)) };
				released.resolve();
				await settle(page);
				const landed = { url: page.url(), ...(await snapshotLoad(page)) };
				const moved = (key: 'listTop' | 'openPaneHeadingTop' | 'lastLineBottom') => (typeof landed[key] === 'number' && typeof at1000[key] === 'number' ? landed[key] - at1000[key] : null);
				return {
					hold,
					role: 'Renata',
					client: CAMILLE,
					viewport: `${width}x${height}`,
					navigation: 'client-side, from the Client record, route warmed first',
					heldRequests: heldPaths.length,
					h1At300ms: at300.h1,
					titlePlaceholderAt300ms: at300.titlePlaceholder,
					at300,
					held: at1000,
					landed,
					movedByLanding: { listTop: moved('listTop'), openPaneHeadingTop: moved('openPaneHeadingTop'), lastLineBottom: moved('lastLineBottom') }
				};
			}));
		}
	}
	stamp('14', out);
});

await section(15, '8a at 375x740', async () => {
	const out: unknown[] = [];
	const engagementId = R.engagements.get(CAMILLE)!;
	await withPage('renata', 375, 740, async (page) => {
		await open(page, addressOf(R, engagementId));
		const allLines = await lines(page);
		const hrefs = allLines.map((l) => ({ href: l.href, text: l.text }));
		for (const { href, text } of hrefs) {
			const reading: Record<string, unknown> = { line: text, role: 'Renata', viewport: '375x740' };
			try {
				if (!(await page.locator('.record-panels li.row a').first().isVisible())) {
					await quiet(page.goBack());
					await quiet(page.waitForSelector('.record-panels li.row a', { timeout: 5000 }));
				}
				await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
				await page.waitForTimeout(250);
				reading.scrollYBefore = await page.evaluate(() => Math.round(window.scrollY));
				await page.locator(`.record-panels a[href="${href}"]`).click({ timeout: 5000 });
				await page.waitForTimeout(600);
				reading.after = await page.evaluate(() => {
					const h1 = document.querySelector('h1') as HTMLElement | null;
					const box = h1?.getBoundingClientRect();
					return {
						scrollY: Math.round(window.scrollY),
						h1Text: h1?.innerText.trim() ?? null,
						h1Top: box ? Math.round(box.top) : null,
						h1Bottom: box ? Math.round(box.bottom) : null,
						h1OnScreen: box ? box.bottom > 0 && box.top < window.innerHeight : false,
						openHeading: (document.querySelector('.pane section[data-open] h2') as HTMLElement | null)?.innerText.trim() ?? null,
						openHeadingTop: (() => {
							const heading = document.querySelector('.pane section[data-open] h2');
							return heading ? Math.round(heading.getBoundingClientRect().top) : null;
						})()
					};
				});
			} catch (error) {
				reading.error = String(error).slice(0, 160);
			}
			out.push(reading);
		}
	});
	stamp('15', out);
});

await section(16, 'portal check', async () => {
	const { mintPortalLink, DEMO_CLIENT_EMAIL } = await import('../demo-practice');
	const apiContext = await request.newContext();
	let needles: string[] = [];
	const staffReads: Record<string, unknown> = {};
	try {
		const camilleId = R.engagements.get(CAMILLE)!;
		const staffHeaders = { Cookie: `__session=${R.cookie}` };
		const collect = (value: unknown, into: Set<string>) => {
			if (typeof value === 'string' && value.trim().length >= 16 && !/^[\da-f-]{36}$/.test(value) && !/^\d{4}-\d\d-\d\dT/.test(value)) into.add(value.trim());
			else if (Array.isArray(value)) for (const item of value) collect(item, into);
			else if (typeof value === 'object' && value !== null) for (const item of Object.values(value)) collect(item, into);
		};
		const found = new Set<string>();
		const care = await send(apiContext, 'GET /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}', { practiceId: R.practiceId, engagementId: camilleId, planType: 'care_plan' }, staffHeaders);
		collect(care, found);
		const notes = await send(apiContext, 'GET /api/practices/{practiceId}/clients/{clientId}/notes', { practiceId: R.practiceId, clientId: R.clientIds.get(CAMILLE)! }, staffHeaders);
		const noteTexts = new Set<string>();
		collect(notes, noteTexts);
		for (const text of noteTexts) found.add(text);
		needles = [...found];
		staffReads.careAndNoteStrings = needles.length;
		staffReads.noteStrings = noteTexts.size;
		staffReads.sample = needles.slice(0, 6).map((n) => n.slice(0, 50));
		const link = await mintPortalLink(apiContext, DEMO_CLIENT_EMAIL);
		const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token')!;
		const { sessionCookieFrom } = await import('../../e2e/auth');
		const accepted = await apiContext.post(bffUrl('POST /api/portal/magic-link', {}), { data: { token } });
		if (!accepted.ok()) throw new Error(`portal sign-in answered ${accepted.status()}`);
		const clientCookie = sessionCookieFrom(accepted, 'portal magic-link').Cookie.replace(/^__session=/, '');
		const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
		await context.addCookies([{ name: '__session', value: clientCookie, url: baseUrl, httpOnly: true, secure: false, sameSite: 'Lax' }]);
		await context.route(
			(url) => url.pathname.startsWith('/api/'),
			(route) => {
				if (route.request().method() === 'GET' || route.request().method() === 'HEAD') return route.fallback();
				aborted.push(`client ${route.request().method()} ${new URL(route.request().url()).pathname}`);
				return route.abort();
			}
		);
		const page = await context.newPage();
		const requests: { status: number; url: string; bytes: number; needleHits: string[] }[] = [];
		page.on('response', async (response) => {
			const url = new URL(response.url());
			if (!url.pathname.startsWith('/api/')) return;
			let text = '';
			try {
				text = await response.text();
			} catch {
				/*
				no body
				*/
			}
			requests.push({ status: response.status(), url: `${url.pathname}${url.search}`, bytes: text.length, needleHits: needles.filter((n) => text.includes(n)).map((n) => n.slice(0, 40)) });
		});
		const base = `${baseUrl}/portal/engagements/${camilleId}`;
		const pages: Record<string, unknown> = {};
		for (const sub of ['', '/birth-plan', '/contract', '/invoices', '/messages', '/notifications']) {
			await page.goto(`${base}${sub}`);
			await settle(page);
			await page.waitForTimeout(800);
			const text = await page.evaluate(() => document.body.innerText.replaceAll(/\s+/g, ' ').trim());
			pages[sub || '(hub)'] = { url: page.url(), bytes: text.length, careOrNoteTextOnPage: needles.filter((n) => text.includes(n)).map((n) => n.slice(0, 40)), mentionsCarePlan: /care plan/i.test(text), mentionsStaffNotes: /staff note/i.test(text) };
		}
		const engagementPathId = base.split('/').pop()!;
		const probes: Record<string, unknown> = {};
		for (const path of [
			bffPath('GET /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}', { practiceId: R.practiceId, engagementId: engagementPathId, planType: 'care_plan' }),
			bffPath('GET /api/practices/{practiceId}/clients/{clientId}/notes', { practiceId: R.practiceId, clientId: R.clientIds.get(CAMILLE)! }),
			bffPath('GET /api/practices/{practiceId}/engagements/{engagementId}/visits', { practiceId: R.practiceId, engagementId: engagementPathId }),
			bffPath('GET /api/practices/{practiceId}/engagements/{engagementId}', { practiceId: R.practiceId, engagementId: engagementPathId })
		]) {
			const response = await context.request.get(`${baseUrl}${path}`);
			const text = await response.text();
			probes[path.replace(R.practiceId, '{practice}').replace(engagementPathId, '{engagement}')] = { status: response.status(), body: text.slice(0, 160), needleHits: needles.filter((n) => text.includes(n)).length };
		}
		stamp('16', {
			client: DEMO_CLIENT_EMAIL,
			summary: { needles: needles.length, responsesWithNeedles: requests.filter((r) => r.needleHits.length > 0).length, pagesWithNeedles: Object.values(pages).filter((p) => (p as { careOrNoteTextOnPage: string[] }).careOrNoteTextOnPage.length > 0).length, apiRequests: requests.length },
			staffReads,
			pages,
			staffEndpointsAsTheClient: probes,
			requests
		});
		await context.close();
	} finally {
		await apiContext.dispose();
	}
});

await section(17, '8a one line after another, and the Care Plan page', async () => {
	const out: unknown[] = [];
	const engagementId = R.engagements.get(CAMILLE)!;
	for (const [width, height] of [
		[1280, 800],
		[1440, 900]
	] as const) {
		await withPage('renata', width, height, async (page) => {
			await open(page, addressOf(R, engagementId));
			const drawnLines = await lines(page);
			const order = ['#birth-plan', '#visits', '#messages', ...drawnLines.map((l) => l.href ?? '')];
			for (const href of order) {
				const reading: Record<string, unknown> = { picked: href, role: 'Renata', viewport: `${width}x${height}` };
				try {
					await page.locator(`.record-panels a[href="${href}"]`).click({ timeout: 5000 });
					if (href === '#messages') await quiet(page.locator('.pane textarea').first().waitFor({ state: 'visible', timeout: 8000 }));
					await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
					await page.waitForTimeout(600);
					Object.assign(
						reading,
						await page.evaluate(() => {
							const box = document.querySelector('h1')?.getBoundingClientRect();
							return {
								scrollY: Math.round(window.scrollY),
								h1Top: box ? Math.round(box.top) : null,
								h1Bottom: box ? Math.round(box.bottom) : null,
								h1OnScreen: box ? box.bottom > 0 && box.top < window.innerHeight : false,
								documentHeight: document.documentElement.scrollHeight
							};
						})
					);
				} catch (error) {
					reading.error = String(error).slice(0, 160);
				}
				out.push(reading);
			}
		});
	}
	for (const [width, height] of [
		[1440, 900],
		[375, 740]
	] as const) {
		await withPage('renata', width, height, async (page) => {
			await open(page, addressOf(R, engagementId));
			await page.locator('.record-panels a[href="#care-plan"]').click({ timeout: 5000 });
			await page.waitForTimeout(600);
			out.push({
				carePlan: `${width}x${height}`,
				...(await page.evaluate(() => {
					const answer = document.querySelector('.pane section[data-open] .answer')?.getBoundingClientRect();
					return {
						documentHeight: document.documentElement.scrollHeight,
						firstAnswerTop: answer ? Math.round(answer.top) : null,
						scrollY: Math.round(window.scrollY)
					};
				}))
			});
		});
	}
	stamp('17', out);
});

await browser.close();
results.abortedNonGet = [...new Set([...((results.abortedNonGet as string[] | undefined) ?? []), ...aborted])];
const keptFromEarlier = ((results.notGathered as string[] | undefined) ?? []).filter((note) => ONLY && !ONLY.has(Number(note.split('.', 1)[0])));
results.notGathered = [...keptFromEarlier, ...notGathered];
await Bun.write(`${outputDirectory}/reads.json`, JSON.stringify(results, undefined, '\t'));

const TITLES: Record<string, string> = {
	'1': '1. 6a/T2, T8: lines, h1, nav, strip, headings, call link',
	'2': '2. 6d: line order',
	'3': '3. 1b/2b: the strip',
	'4': '4. 1a: each read held ~2s alone',
	'5': '5. T10: each read refused alone',
	'6': '6. 1d: response JSON beside the drawn strings',
	'7': '7. 1e + cross-cutting: console errors, page errors, overflow',
	'8': '8. 4a/4b/8a/8c/8i: layout per pane at 1440 and 1280; .split inline size',
	'9': '9. 4h: per pane at 375x740 and 320x640',
	'10': '10. Roles',
	'11': '11. Priya (and Dee) offline',
	'12': '12. Craft C2: computed type styles, role by screen (Engagement record, Client record, Invoices list), light and dark',
	'13': '13. Craft C3: caret, scrollbar, selection, link underline and focus ring, light and dark',
	'14': '14. 1a warm: client-side from the Client record, three holds, 1280x800 and 375x740',
	'15': '15. 8a at 375x740: each line picked from the list scrolled to its end, is the h1 on screen',
	'16': '16. The portal check: signed in as the Client, what the portal never serves',
	'17': '17. 8a one line picked after another at 1280x800 and 1440x900 (scrollY, the h1 rect), and the Care Plan page height at 1440x900 and its first answer at 375x740'
};
const sha = process.env.HEAD_SHA ?? Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: import.meta.dir }).stdout.toString().trim();
let md = `# Engagement record, machine-read evidence\n\nHEAD: \`${sha}\`. Base URL ${baseUrl}. Generated by \`app/scripts/climb-evidence/reads.ts\` (untracked) on ${new Date().toISOString()}. Light scheme throughout. Raw readings: \`reads.json\` beside this file. Every non-GET /api/ request from a browser context was aborted; aborted: ${JSON.stringify(results.abortedNonGet)}.\n\n`;
for (const [key, title] of Object.entries(TITLES)) {
	md += `## ${title}\n\n`;
	const value = results[key];
	if (value === undefined) {
		md += '(not gathered; see Not gathered)\n\n';
		continue;
	}
	if (key === '12') md += `${(value as { table: string }).table}\n\nDiffering cells: ${JSON.stringify((value as { differences: string[] }).differences, undefined, 1)}\n\n`;
		const items = Array.isArray(value) ? value : Object.entries(value as Record<string, unknown>).map(([k, v]) => ({ part: k, v }));
	for (const item of items) md += '```json\n' + JSON.stringify(item, undefined, 1).slice(0, 12_000) + '\n```\n\n';
}
md += `## Not gathered\n\n${(results.notGathered as string[]).map((n) => `- ${n}`).join('\n') || '- (nothing failed in the script; see the caller notes)'}\n`;
await Bun.write(`${outputDirectory}/reads.md`, md);
console.log('done');
