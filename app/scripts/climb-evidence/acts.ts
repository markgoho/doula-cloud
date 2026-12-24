// `bun scripts/climb-evidence/acts.ts <base URL> <output dir> [only]` -- machine-read
// evidence of the Engagement record's acts for a blind grading round. Every
// non-GET to /api/ is fulfilled here with a refusal: nothing reaches the BFF.
/* eslint-disable unicorn/no-null -- the evidence JSON records an absent reading as null, and undefined would drop the key */
/* eslint-disable unicorn/prefer-dom-node-text-content -- innerText reads what a person sees; textContent reads hidden text too */
/* eslint-disable unicorn-js/consistent-function-scoping -- a helper used inside page.evaluate must stay inside its callback, which runs in the browser */
import { chromium, request, type Browser, type BrowserContext, type Locator, type Page, type Route } from '@playwright/test';
import type { BffRoutes } from '../../src/lib/bff.generated';
import type { RouteParameters } from '../../src/lib/bffRoute';
import { signIn } from '../../e2e/auth';
import { bffPath } from '../../e2e/bffUrl';
import { API_URL } from '../../e2e/ports';
import { CAMILLE_LISTED_NAME } from '../demo-practice';
import { clientIdsByName, installRecordReaders, lineIds, openSection, sectionIds, waitForPanels, waitForRecord } from '../recordScreen';
import { send, signInWithPassword } from '../seedThroughBff';

const [argumentBaseUrl, outputDirectory, only] = process.argv.slice(2);
if (!argumentBaseUrl || !outputDirectory) throw new Error('usage: bun acts.ts <base URL> <output dir> [only]');
const baseUrl: string = argumentBaseUrl;
await Bun.$`mkdir -p ${outputDirectory}/shots`;

function textOf(value: unknown): string {
	if (value === undefined || value === null) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return JSON.stringify(value);
}

async function orElse<T>(work: Promise<T>, fallback: T): Promise<T> {
	try {
		return await work;
	} catch {
		return fallback;
	}
}

async function flatInnerText(locator: Locator, limit: number) {
	const value = await orElse(locator.innerText(), '');
	return value.replaceAll(/\s+/g, ' ').slice(0, limit);
}

async function firstInnerLines(locator: Locator, count: number) {
	const value = await orElse(locator.innerText(), '');
	return value.split('\n').slice(0, count);
}

async function linesOf(text: Promise<string>, count: number) {
	const value = await text;
	return value.split('\n').slice(0, count);
}

const READERS = {
	renata: 'renata.alvarez@sim.doula.cloud',
	dee: 'dee.whitlock@sim.doula.cloud',
	priya: 'priya.raman@sim.doula.cloud',
	lena: 'lena.vasquez@sim.doula.cloud'
} as const;
type ReaderName = keyof typeof READERS;
const camille = CAMILLE_LISTED_NAME;
const CLIENTS = [camille, 'Odalys Reyes', 'Imani Brooks', 'Tamsin Reyes', 'Morgan Grier', 'Reese Bishop', 'Jamie Bishop', 'Morgan Calloway'];

interface Reach {
	practiceId: string;
	cookie: string;
	engagements: Map<string, string>;
	clientIds: Map<string, string>;
}

const results: Record<string, unknown> = {};
const notGathered: string[] = [];
function put(section: string, key: string, value: unknown) {
	const bucket = (results[section] ??= {}) as Record<string, unknown>;
	bucket[key] = value;
	console.log(`[${section}] ${key}: ${JSON.stringify(value).slice(0, 600)}`);
}

async function reachOf(email: string): Promise<Reach> {
	const context = await request.newContext();
	try {
		const idToken = await signInWithPassword(context, email);
		if (idToken === undefined) throw new Error(`${email} has no account`);
		const headers = await signIn(context, API_URL, idToken);
		const { memberships } = await send(context, 'GET /api/staff/session', {}, headers);
		const practiceId = memberships.find((m) => m.practiceName.startsWith('Rooted'))!.practiceId;
		const clientIds = await clientIdsByName(context, practiceId, headers);
		const engagements = new Map<string, string>();
		const readable = email.startsWith('lena') ? [...new Set(['Morgan Grier', ...clientIds.keys().take(20)])] : CLIENTS;
			for (const client of readable) {
			const clientId = clientIds.get(client);
			if (clientId === undefined) continue;
			try {
				const detail = await send(context, 'GET /api/practices/{practiceId}/clients/{clientId}', { practiceId, clientId }, headers);
				if ('engagements' in detail && detail.engagements[0]) engagements.set(client, detail.engagements[0].engagementId);
			} catch {
				/*
				not readable for this reader
				*/
			}
		}
		return { practiceId, cookie: headers.Cookie.replace(/^__session=/, '').split(';', 1).join(''), engagements, clientIds };
	} finally {
		await context.dispose();
	}
}

// ---- the guard: every non-GET to /api/ is answered here ----
type Refusal = { kind: 'status'; status: number } | { kind: 'abort' };
interface Caught {
	method: string;
	path: string;
	body: string;
	answered: string;
}
interface Session {
	page: Page;
	context: BrowserContext;
	reach: Reach;
	reader: ReaderName;
	width: number;
	caught: Caught[];
	queue: Refusal[];
	marker: string;
	gets: string[];
	getRefusal?: Refusal;
	getPattern?: RegExp;
	getHoldMs?: number;
	firstFieldKey?: string;
	isOffline?: boolean;
	isPassing?: boolean;
	pressedAt?: number;
}

function refusalBody(status: number, postBody: string, marker: string, firstFieldKey?: string) {
	if (status === 403) return { code: 'FORBIDDEN', message: 'You do not have permission to do this.' };
	if (status >= 500) return { code: 'INTERNAL', message: 'Something went wrong on our side.' };
	let key = firstFieldKey ?? 'value';
	if (!firstFieldKey) {
		try {
			const parsed = JSON.parse(postBody) as Record<string, unknown>;
			const keys = Object.keys(parsed);
			key = keys.find((k) => typeof parsed[k] === 'string' && marker !== '' && String(parsed[k]).includes(marker)) ?? keys.at(0) ?? key;
		} catch {
			/*
			not JSON
			*/
		}
	}
	return { code: 'INVALID_ARGUMENT', message: 'Check what you entered.', details: { [key]: `Enter a different ${key} (the evidence script refuses this one).` } };
}

async function open(browser: Browser, reach: Reach, reader: ReaderName, width: number, height: number): Promise<Session> {
	const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
	await installRecordReaders(context);
	await context.addCookies([{ name: '__session', value: reach.cookie, url: baseUrl, httpOnly: true, secure: false, sameSite: 'Lax' }]);
	const page = await context.newPage();
	const session: Session = { page, context, reach, reader, width, caught: [], queue: [], marker: '', gets: [] };
	await context.route(
		(url) => url.pathname.startsWith('/api/'),
		async (route: Route) => {
			const request_ = route.request();
			if (request_.method() === 'HEAD' || request_.method() === 'OPTIONS') return route.continue();
			const path = new URL(request_.url()).pathname;
			const body = request_.postData() ?? '';
			if (request_.method() === 'POST' && /\/api\/practices\/[^/]+\/clients\/list$/.test(path)) return route.continue();
			// The page after the first of a list whose cursor holds a person's data is a read sent as a POST (#4011).
			const isRead = request_.method() === 'GET' || path.endsWith('/visits/list');
			if (!isRead && session.isPassing) {
				session.caught.push({ method: request_.method(), path, body: body.slice(0, 300), answered: 'passed through to the BFF' });
				return route.continue();
			}
			if (session.isOffline) {
				session.caught.push({ method: request_.method(), path: `${path}${new URL(request_.url()).search}`, body: body.slice(0, 300), answered: 'offline (connection aborted)' });
				return route.abort('internetdisconnected');
			}
			if (isRead && session.getRefusal && (!session.getPattern || session.getPattern.test(`${path}${new URL(request_.url()).search}`))) {
				const refusal = session.getRefusal;
				session.getRefusal = undefined;
				const sentAt = session.pressedAt === undefined ? 'before the press' : `${Date.now() - session.pressedAt}ms after the press`;
				if (session.getHoldMs !== undefined) await new Promise((resolve) => { setTimeout(resolve, session.getHoldMs); });
				session.caught.push({ method: 'GET', path: `${path}${new URL(request_.url()).search}`, body: sentAt, answered: refusal.kind === 'abort' ? 'abort' : String(refusal.status) });
				if (refusal.kind === 'abort') return route.abort('failed');
				return route.fulfill({ status: refusal.status, contentType: 'application/json', body: JSON.stringify(refusalBody(refusal.status, '', '')) });
			}
			if (isRead) {
				session.gets.push(`${path}${new URL(request_.url()).search}`);
				return route.continue();
			}
			const refusal = session.queue.shift() ?? { kind: 'status', status: 403 };
			const answer = refusal.kind === 'abort' ? undefined : refusalBody(refusal.status, body, session.marker, session.firstFieldKey);
			session.caught.push({ method: request_.method(), path, body: body.slice(0, 300), answered: refusal.kind === 'abort' ? 'abort' : `${refusal.status} ${JSON.stringify(answer)}` });
			if (refusal.kind === 'abort') return route.abort('failed');
			return route.fulfill({ status: refusal.status, contentType: 'application/json', body: JSON.stringify(answer) });
		}
	);
	return session;
}

async function settle(page: Page, ms = 300) {
	try {
		await page.waitForLoadState('networkidle', { timeout: 2000 });
	} catch {
		/*
		busy
		*/
	}
	await page.waitForTimeout(ms);
}

function recordUrl(s: Session, client: string) {
	const id = s.reach.engagements.get(client);
	if (!id) throw new Error(`${client} not visible to ${s.reader}`);
	return `${baseUrl}/practices/${s.reach.practiceId}/engagements/${id}`;
}

async function arrive(s: Session, client: string) {
	await s.page.goto(recordUrl(s, client));
	await waitForPanels(s.page);
	await settle(s.page, 500);
}

// Opens a section and returns the presses it took.
async function line(s: Session, id: string) {
	const presses = await openSection(s.page, id);
	await settle(s.page, 400);
	return presses;
}

async function focused(page: Page) {
	return page.evaluate(() => {
		const element = document.activeElement as HTMLElement | null;
		if (!element || element === document.body) return { tag: 'body', name: '' };
		const text = (n: Element | null) => (n?.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
		let name = '';
		const labelledby = element.getAttribute('aria-labelledby');
		if (labelledby) name = labelledby.split(' ').map((id) => text(id ? document.querySelector(`#${CSS.escape(id)}`) : null)).join(' ');
		if (!name) name = element.getAttribute('aria-label') ?? '';
		if (!name && 'labels' in element && ((element as HTMLInputElement).labels?.length ?? 0) > 0) name = text((element as HTMLInputElement).labels![0]!); // labels.length is truthy above
		if (!name) name = text(element).slice(0, 80);
		const box = element.getBoundingClientRect();
		return {
			tag: element.tagName.toLowerCase(),
			type: element.getAttribute('type') ?? undefined,
			role: element.getAttribute('role') ?? undefined,
			name: name.slice(0, 120),
			value: 'value' in element ? String((element as HTMLInputElement).value).slice(0, 80) : undefined,
			top: Math.round(box.top),
			bottom: Math.round(box.bottom)
		};
	});
}

async function mainText(page: Page) {
	return page.evaluate(() => (document.querySelector('main') ?? document.body).innerText.replaceAll(/\s+/g, ' ').trim());
}

// The open form or dialog: an open dialog, else the form holding focus, else the last form in main.
async function describeOpen(page: Page) {
	return page.evaluate(() => {
		const visible = (element: Element) => {
			const b = element.getBoundingClientRect();
			return b.width > 0 && b.height > 0;
		};
		const dialog = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].find((element) => visible(element)) as HTMLElement | undefined;
		const active = document.activeElement as HTMLElement | null;
		const container = (dialog ?? active?.closest('form') ?? active?.closest('[role="group"], fieldset, details[open], section') ?? null);
		if (!container) return { kind: 'none' };
		const text = (n: Element | null) => (n?.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
		const labels = [...container.querySelectorAll('label, legend')].map((label) => text(label)).filter(Boolean).slice(0, 20);
		const fields = [...container.querySelectorAll('input:not([type=hidden]), textarea, select')].filter((field) => visible(field)).map((f) => {
			const element = f as HTMLInputElement;
			return `${element.tagName.toLowerCase()}${element.type ? `[${element.type}]` : ''} "${element.labels?.[0] ? text(element.labels[0]) : (element.getAttribute('aria-label') ?? element.name)}"`;
		});
		const buttons = [...container.querySelectorAll('button, a[href]')].filter((control) => visible(control)).map((b) => {
			const cs = getComputedStyle(b);
			return { name: (b.getAttribute('aria-label') ?? text(b)).slice(0, 60), tag: b.tagName.toLowerCase(), cls: (b.getAttribute('class') ?? '').slice(0, 80), bg: cs.backgroundColor, color: cs.color, type: b.getAttribute('type') ?? '' };
		});
		return {
			kind: dialog ? `dialog(${dialog.tagName.toLowerCase()})` : container.tagName.toLowerCase(),
			heading: text(container.querySelector('h1, h2, h3, h4, legend')),
			text: container.innerText.replaceAll(/\s+/g, ' ').trim().slice(0, 900),
			labels,
			fields,
			buttons
		};
	});
}

async function nameOf(locator: Locator) {
	return locator.evaluate((element) => (element.getAttribute('aria-label') ?? element.textContent).replaceAll(/\s+/g, ' ').trim().slice(0, 80));
}

async function anyVisible(page: Page, selector: string) {
	return page.evaluate((sel) => [...document.querySelectorAll(sel)].some((element) => element.getBoundingClientRect().height > 0), selector);
}

// Opens the form by `opener`, reads it, then Cancel, reopen, Escape.
async function probeForm(s: Session, label: string, opener: () => Locator, pressesBefore: number, shot?: string, cancelOf?: (page: Page) => Locator) {
	const page = s.page;
	const out: Record<string, unknown> = { reader: s.reader, width: s.width };
	try {
		const control = opener();
		let isDrawn = true;
		try {
			await control.first().waitFor({ state: 'visible', timeout: 2500 });
		} catch {
			isDrawn = false;
		}
		if (!isDrawn) {
			out.notDrawn = 'the opener is not drawn on this Client';
			return out;
		}
		out.opener = await nameOf(control.first());
		out.openerTag = await control.first().evaluate((element) => element.tagName.toLowerCase());
		const before = await mainText(page);
		const caughtBefore = s.caught.length;
		await control.first().click();
		await page.waitForTimeout(500);
		out.presses = pressesBefore + 1;
		out.focusAfterOpen = await focused(page);
		out.form = await describeOpen(page);
		out.sentOnOpen = s.caught.slice(caughtBefore);
		if (shot) await page.screenshot({ path: `${outputDirectory}/shots/${shot}.png` });
		const cancel = cancelOf ? cancelOf(page) : page.getByRole('button', { name: /^cancel$/i });
		const cancelCount = await cancel.count();
		let visibleCancel: Locator | undefined;
		for (let index = 0; index < cancelCount; index++) if (await cancel.nth(index).isVisible()) visibleCancel = cancel.nth(index);
		out.hasCancel = visibleCancel !== undefined;
		if (visibleCancel) {
			await visibleCancel.click();
			await page.waitForTimeout(400);
			out.focusAfterCancel = await focused(page);
			out.pageUnchangedAfterCancel = (await mainText(page)) === before;
			out.dialogOpenAfterCancel = await anyVisible(page, 'dialog[open], [role="dialog"]');
		}
		// Escape
		const again = opener();
		if (await orElse(again.first().isVisible(), false)) {
			await again.first().click();
			await page.waitForTimeout(400);
			const focusBeforeEscape = await focused(page);
			await page.keyboard.press('Escape');
			await page.waitForTimeout(400);
			const stillOpen = await describeOpen(page);
			out.escape = {
				focusBeforeEscape,
				focusAfterEscape: await focused(page),
				dialogOpenAfterEscape: await anyVisible(page, 'dialog[open], [role="dialog"]'),
				formStillThere: stillOpen.kind !== 'none' && JSON.stringify(stillOpen.fields) === JSON.stringify((out.form as { fields?: unknown }).fields) && ((out.form as { fields?: string[] }).fields?.length ?? 0) > 0,
				pageUnchanged: (await mainText(page)) === before
			};
			// close whatever is still open
			const c2 = page.getByRole('button', { name: /^cancel$/i });
			for (let index = 0; index < (await c2.count()); index++) if (await c2.nth(index).isVisible()) await c2.nth(index).click();
		} else {
			out.escape = 'opener not visible after Cancel; Escape not tried';
		}
		out.sentInAll = s.caught.slice(caughtBefore);
	} catch (error) {
		out.error = String(error).slice(0, 200);
	}
	return out;
}

// ---- explore: dump the controls on each pane ----
async function explore(browser: Browser, reaches: Map<ReaderName, Reach>) {
	for (const [reader, client, panes] of [
		['renata', camille, ''],
		['priya', camille, 'visits care-plan birth-plan messages birth-outcome'],
		['dee', camille, 'invoices'],
		['renata', 'Tamsin Reyes', 'offers'],
		['renata', 'Morgan Grier', 'doula-fees'],
		['renata', 'Reese Bishop', 'doula-fees'],
		['renata', 'Odalys Reyes', 'contract'],
		['renata', 'Imani Brooks', 'contract'],
		['dee', 'Imani Brooks', 'invoices'],
		['renata', 'Jamie Bishop', 'birth-outcome'],
		['renata', 'Morgan Calloway', 'visits']
	] as [ReaderName, string, string][]) {
		const s = await open(browser, reaches.get(reader)!, reader, 1280, 800);
		try {
			await arrive(s, client);
			const header = await s.page.evaluate(() => {
				const nav = globalThis.recordOnScreen.panels().at(0) ?? null;
				const all = [...document.querySelectorAll('main button, main a[href]')];
				const before = all.filter((b) => nav !== null && (b.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
				return before.map((b) => `${b.tagName.toLowerCase()}:${(b.getAttribute('aria-label') ?? b.textContent).replaceAll(/\s+/g, ' ').trim().slice(0, 60)}`);
			});
			put('explore', `${reader} ${client} header`, header);
			const drawnIds = await sectionIds(s.page);
			const all = drawnIds.map((id) => `#${id}`);
			put('explore', `${reader} ${client} lines`, all);
			const hrefs = panes ? panes.split(' ').map((p) => `#${p}`) : all;
			for (const href of hrefs) {
				await line(s, href.slice(1));
				const controls = await s.page.evaluate((id) => {
					const main = document.querySelector(`section#${id}`) ?? document.body;
					const bar = document.querySelector('main header');
					return [
						`headerTag=${bar ? bar.querySelectorAll('button, a[href]').length : 'none'}`,
						`text=${(main as HTMLElement).innerText.replaceAll(/\s+/g, ' ').slice(0, 300)}`,
						...[...main.querySelectorAll('button, a[href], summary, select')]
							.filter((b) => b.getBoundingClientRect().height > 0)
							.map((b) => `${b.tagName.toLowerCase()}:${(b.getAttribute('aria-label') ?? b.textContent).replaceAll(/\s+/g, ' ').trim().slice(0, 50)}`)
					];
				}, href.slice(1));
				put('explore', `${reader} ${client} ${href}`, controls);
			}
		} catch (error) {
			put('explore', `${reader} ${client} error`, String(error).slice(0, 200));
		}
		put('explore', `${reader} ${client} caught`, s.caught);
		await s.context.close();
	}
}

// ---- shared readers ----
const section = (page: Page, id: string) => page.locator(`section#${id}`);
const inSection = (page: Page, id: string, role: 'button' | 'link', name: string | RegExp, isExact = true) => () =>
	section(page, id).getByRole(role, { name, exact: typeof name === 'string' ? isExact : undefined }).filter({ visible: true });

// The header's controls are the ones drawn before the panels, and each panel's own act, which is in none of its rows.
async function tagHeader(page: Page) {
	await page.evaluate(() => {
		const panels = globalThis.recordOnScreen.panels();
		const first = panels.at(0);
		const headerControls = [...document.querySelectorAll('main button, main a[href]')].filter(
			(b) => first !== undefined && b.closest('dialog:not([open])') === null && ((b.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 || (panels.some((panel) => panel.contains(b)) && b.closest('li') === null))
		);
		for (const [index, b] of headerControls.entries()) (b as HTMLElement).dataset.evH = `${index}:${(b.getAttribute('aria-label') ?? b.textContent).replaceAll(/\s+/g, ' ').trim()}`;
	});
}
const headerControl = (page: Page, text: string, nth = 0) => () => page.locator(`[data-ev-h$=":${text}"]`).nth(nth);

// The Visits already kept, which the section lists after the ones coming up.
const earlierVisits = (page: Page) => section(page, 'visits').getByRole('list').last();

const moreActs = (index: number) => async (s: Session) => {
	await section(s.page, 'invoices').getByRole('button', { name: /^More acts, / }).nth(index).click();
	await s.page.waitForTimeout(400);
	return 1;
};

// The times away already recorded, and the act that adds one, are in the drawer the section's own act opens.
async function openTimeAway(s: Session) {
	await section(s.page, 'on-call').getByRole('button', { name: 'Add time away' }).click();
	await s.page.waitForTimeout(400);
	return 1;
}

const inTimeAway = (page: Page, name: string | RegExp) => () => page.getByRole('dialog', { name: 'Time away' }).getByRole('button', { name });

async function rectOf(locator: Locator) {
	const box = await orElse(locator.first().boundingBox(), null);
	return box ? { top: Math.round(box.y), bottom: Math.round(box.y + box.height) } : null;
}

async function withSession<T>(browser: Browser, reaches: Map<ReaderName, Reach>, reader: ReaderName, width: number, height: number, work: (s: Session) => Promise<T>) {
	const s = await open(browser, reaches.get(reader)!, reader, width, height);
	try {
		return await work(s);
	} finally {
		await s.context.close();
	}
}

type Probe = { key: string; reader: ReaderName; client: string; pane?: string; width?: number; height?: number; before?: (s: Session) => Promise<number>; opener: (s: Session) => () => Locator; shot?: string; cancelOf?: (page: Page) => Locator };

async function runProbe(browser: Browser, reaches: Map<ReaderName, Reach>, sectionName: string, p: Probe) {
	try {
		const value = await withSession(browser, reaches, p.reader, p.width ?? 1280, p.height ?? 800, async (s) => {
			await arrive(s, p.client);
			await tagHeader(s.page);
			let presses = p.pane ? await line(s, p.pane) : 0;
			if (p.before) presses += await p.before(s);
			return { client: p.client, pane: p.pane ?? 'header', ...(await probeForm(s, p.key, p.opener(s), presses, p.shot, p.cancelOf)) };
		});
		put(sectionName, p.key, value);
	} catch (error) {
		put(sectionName, p.key, { error: String(error).slice(0, 200) });
		notGathered.push(`${sectionName} ${p.key}: ${String(error).slice(0, 120)}`);
	}
}

function probes3b(): Probe[] {
	const b = (s: Session) => s.page;
	return [
		{ key: 'due date Change', reader: 'renata', client: camille, opener: (s) => headerControl(b(s), 'Change due date'), shot: '3b-due-date' },
		{ key: 'End care', reader: 'renata', client: camille, opener: (s) => headerControl(b(s), 'End care'), shot: '5a-end-care' },
		{ key: "Doulas' Change", reader: 'renata', client: camille, opener: (s) => headerControl(b(s), 'Change'), shot: '3b-doulas-change' },
		{
			key: 'Remove (inside the Doulas dialog)',
			reader: 'renata',
			client: camille,
			before: async (s) => {
				await headerControl(s.page, 'Change')().click();
				await s.page.waitForTimeout(500);
				return 1;
			},
			opener: (s) => () => s.page.getByRole('button', { name: /^remove$/i }).filter({ visible: true }),
			shot: '5a-take-off',
			cancelOf: (page) => page.getByRole('dialog').getByRole('listitem').getByRole('button', { name: /^cancel$/i })
		},
		{ key: 'Add a Doula (Tamsin header)', reader: 'renata', client: 'Tamsin Reyes', opener: (s) => headerControl(b(s), 'Add a Doula') },
		{ key: 'Put another Doula on this birth (on call)', reader: 'renata', client: camille, pane: 'on-call', opener: (s) => inSection(b(s), 'on-call', 'button', 'Add a Doula') },
		{ key: 'Add time away', reader: 'renata', client: camille, pane: 'on-call', before: openTimeAway, opener: (s) => inTimeAway(b(s), 'Add time away') },
		{ key: 'gap Change', reader: 'renata', client: camille, pane: 'on-call', before: openTimeAway, opener: (s) => inTimeAway(b(s), /^Change when .* cannot be reached/) },
		{ key: 'Change days', reader: 'renata', client: camille, pane: 'on-call', opener: (s) => inSection(b(s), 'on-call', 'link', /^Change days/) },
		{ key: 'gap Clear', reader: 'renata', client: camille, pane: 'on-call', before: openTimeAway, opener: (s) => inTimeAway(b(s), /^Clear /), shot: '5a-clear' },
		{ key: 'Birth outcome correction (Jamie)', reader: 'renata', client: 'Jamie Bishop', pane: 'birth-outcome', opener: (s) => inSection(b(s), 'birth-outcome', 'button', 'Correct what was recorded') },
		{ key: 'Change the Draft Contract (Odalys)', reader: 'renata', client: 'Odalys Reyes', pane: 'contract', opener: (s) => inSection(b(s), 'contract', 'button', 'Change the Draft Contract') },
		{ key: 'Void this Contract (Camille)', reader: 'renata', client: camille, pane: 'contract', opener: (s) => inSection(b(s), 'contract', 'link', 'Void this Contract'), shot: '8f-void-camille' },
		{ key: 'Decline void request (Imani)', reader: 'renata', client: 'Imani Brooks', pane: 'contract', opener: (s) => inSection(b(s), 'contract', 'button', 'Decline') },
		{ key: 'Void this Contract (Imani, open request)', reader: 'renata', client: 'Imani Brooks', pane: 'contract', opener: (s) => inSection(b(s), 'contract', 'link', 'Void this Contract'), shot: '8f-void-imani' },
		{ key: 'Add a Visit', reader: 'priya', client: camille, pane: 'visits', opener: (s) => inSection(b(s), 'visits', 'button', 'Add a Visit') },
		{ key: 'Visit Change (most recent past)', reader: 'priya', client: camille, pane: 'visits', opener: (s) => () => earlierVisits(b(s)).getByRole('button', { name: /^Change the Visit/ }) },
		{ key: 'Visit Write notes (upcoming)', reader: 'priya', client: camille, pane: 'visits', opener: (s) => inSection(b(s), 'visits', 'button', /^Change the Visit/) },
		{ key: 'Reassign (Renata; Priya has none)', reader: 'renata', client: camille, pane: 'visits', opener: (s) => inSection(b(s), 'visits', 'button', /^Reassign/) },
		{ key: 'Care Plan pencil', reader: 'priya', client: camille, pane: 'care-plan', opener: (s) => inSection(b(s), 'care-plan', 'button', /^Change:/) },
		{ key: 'Care Plan Add', reader: 'priya', client: camille, pane: 'care-plan', opener: (s) => inSection(b(s), 'care-plan', 'button', /^Add/) },
		{ key: 'Change the Birth Plan', reader: 'priya', client: camille, pane: 'birth-plan', opener: (s) => inSection(b(s), 'birth-plan', 'button', 'Change the Birth Plan') },
		{ key: 'Messages reply field (Priya)', reader: 'priya', client: camille, pane: 'messages', opener: (s) => () => section(b(s), 'messages').locator('textarea').filter({ visible: true }) },
		{ key: 'Create Invoice (Camille, Dee)', reader: 'dee', client: camille, pane: 'invoices', opener: (s) => inSection(b(s), 'invoices', 'button', /create invoice/i) },
		{ key: 'Create Invoice (Imani, Dee)', reader: 'dee', client: 'Imani Brooks', pane: 'invoices', opener: (s) => inSection(b(s), 'invoices', 'button', /create invoice/i) },
		{
			key: 'Record payment (Camille INV-0036, Dee)',
			reader: 'dee',
			client: camille,
			pane: 'invoices',
			opener: (s) => inSection(b(s), 'invoices', 'button', 'Record payment'),
			shot: '3b-record-payment'
		},
		{ key: 'Record payment (Imani overdue, Dee)', reader: 'dee', client: 'Imani Brooks', pane: 'invoices', opener: (s) => inSection(b(s), 'invoices', 'button', 'Record payment') },
		{
			key: 'Refund payment (Camille INV-0001, Dee)',
			reader: 'dee',
			client: camille,
			pane: 'invoices',
			before: moreActs(1),
			opener: (s) => inSection(b(s), 'invoices', 'button', /refund/i)
		},
		{
			key: 'Reverse payment (Camille INV-0001, Dee)',
			reader: 'dee',
			client: camille,
			pane: 'invoices',
			before: moreActs(1),
			opener: (s) => inSection(b(s), 'invoices', 'button', /reverse/i)
		},
		{ key: 'Billing question Change (Camille, Dee)', reader: 'dee', client: camille, pane: 'invoices', opener: (s) => inSection(b(s), 'invoices', 'button', /^Change when this Invoice is due/) },
		{ key: 'Billing question Change (Imani, Dee)', reader: 'dee', client: 'Imani Brooks', pane: 'invoices', opener: (s) => inSection(b(s), 'invoices', 'button', /^Change when this Invoice is due/) },
		{ key: 'Invoice Void (Imani, Dee)', reader: 'dee', client: 'Imani Brooks', pane: 'invoices', before: moreActs(0), opener: (s) => inSection(b(s), 'invoices', 'button', 'Void'), shot: '5a-invoice-void-imani' },
		{ key: 'Invoice Write off (Imani, Dee)', reader: 'dee', client: 'Imani Brooks', pane: 'invoices', before: moreActs(0), opener: (s) => inSection(b(s), 'invoices', 'button', 'Write off'), shot: '5a-write-off-imani' },
		{
			key: 'Invoice Void (Camille INV-0036, Dee)',
			reader: 'dee',
			client: camille,
			pane: 'invoices',
			before: moreActs(0),
			opener: (s) => inSection(b(s), 'invoices', 'button', 'Void')
		},
		{
			key: 'Invoice Write off (Camille INV-0036, Dee)',
			reader: 'dee',
			client: camille,
			pane: 'invoices',
			before: moreActs(0),
			opener: (s) => inSection(b(s), 'invoices', 'button', 'Write off')
		},
		{ key: 'Offer this work (Tamsin)', reader: 'renata', client: 'Tamsin Reyes', pane: 'offers', opener: (s) => inSection(b(s), 'offers', 'button', 'Offer this work') },
		{ key: 'Offer Withdraw (Tamsin)', reader: 'renata', client: 'Tamsin Reyes', pane: 'offers', opener: (s) => inSection(b(s), 'offers', 'button', 'Withdraw'), shot: '5a-withdraw' },
		{ key: 'Record fee payment (Reese)', reader: 'renata', client: 'Reese Bishop', pane: 'doula-fees', opener: (s) => inSection(b(s), 'doula-fees', 'button', /^Record fee payment/) },
		{ key: 'Remove payment (Morgan Grier)', reader: 'renata', client: 'Morgan Grier', pane: 'doula-fees', opener: (s) => inSection(b(s), 'doula-fees', 'button', /^Remove payment/), shot: '5a-remove-payment' },
		{ key: 'Birth outcome first answer (Priya, 7f)', reader: 'priya', client: camille, pane: 'birth-outcome', opener: (s) => () => section(b(s), 'birth-outcome').getByRole('radio').filter({ visible: true }) }
	];
}

async function s1(browser: Browser, reaches: Map<ReaderName, Reach>) {
	for (const p of probes3b()) await runProbe(browser, reaches, '1-3b+5a+7f', p);
	const priyaProbes = probes3b().filter((x) => x.reader === 'priya' && ['visits', 'care-plan', 'messages', 'birth-plan'].includes(x.pane ?? ''));
	for (const p of priyaProbes) {
		await runProbe(browser, reaches, '1-3b-375', { ...p, key: `${p.key} @375`, width: 375, height: 740, shot: undefined });
	}
	// Lena's Request void: find her Engagement with a signed Contract.
	const lena = reaches.get('lena');
	if (!lena) {
		notGathered.push('3b Request void: Lena did not sign in');
		return;
	}
	const found = { isFound: false };
	for (const client of ['Morgan Grier', ...lena.engagements.keys()]) {
		if (found.isFound) break;
		// eslint-disable-next-line no-loop-func -- the session is closed before the next iteration
		await withSession(browser, reaches, 'lena', 1280, 800, async (s) => {
			try {
				await arrive(s, client);
				const drawnIds = await lineIds(s.page);
				if (!drawnIds.includes('contract')) return;
				const presses = await line(s, 'contract');
				const button = section(s.page, 'contract').getByRole('button', { name: /request void|ask an owner or admin to void/i }).filter({ visible: true });
				if (!(await button.count())) return;
				found.isFound = true;
				put('1-3b+5a+7f', `Ask an Owner or Admin to void this Contract (Lena on ${client})`, { client, ...(await probeForm(s, 'Request void', () => button, presses, 'lena-ask-to-void')) });
			} catch {
				/*
				next
				*/
			}
		});
	}
	if (!found.isFound) notGathered.push(`3b Request void: none of Lena's ${lena.engagements.size} Engagements showed "Request void" on its Contract pane`);
}

async function s3(browser: Browser, reaches: Map<ReaderName, Reach>) {
	await withSession(browser, reaches, 'renata', 1280, 800, async (s) => {
		for (const client of [camille, 'Imani Brooks']) {
			await arrive(s, client);
			await line(s, 'contract');
			const controls = await section(s.page, 'contract').evaluate((root) =>
				[...root.querySelectorAll('button, a[href], summary')]
					.filter((b) => b.getBoundingClientRect().height > 0)
					.map((b) => {
						const cs = getComputedStyle(b);
						const r = b.getBoundingClientRect();
						return { name: b.textContent.replaceAll(/\s+/g, ' ').trim(), tag: b.tagName.toLowerCase(), bg: cs.backgroundColor, color: cs.color, top: Math.round(r.top), left: Math.round(r.left) };
					})
			);
			const text = await section(s.page, 'contract').innerText();
			put('3-8f', `${client} contract pane controls in DOM order (renata 1280)`, controls);
			put('3-8f', `${client} contract pane text`, text.replaceAll(/\s+/g, ' ').slice(0, 900));
		}
	});
}

async function s5(browser: Browser, reaches: Map<ReaderName, Reach>) {
	await withSession(browser, reaches, 'priya', 375, 740, async (s) => {
		await arrive(s, camille);
		const toVisits = await line(s, 'visits');
		const v = section(s.page, 'visits');
		const earlier = v.getByText('Earlier', { exact: true }).first();
		const firstChange = earlierVisits(s.page).getByRole('button', { name: /^Change the Visit/ }).filter({ visible: true }).first();
		const entry = firstChange.locator('xpath=ancestor::*[self::li or self::article][1]');
		put('5-T3T4T5', 'T3 after Visits line (priya 375x740)', {
			presses: toVisits,
			scrollY: await s.page.evaluate(() => scrollY),
			earlierHeading: await rectOf(earlier),
			mostRecentPastEntry: await rectOf(entry),
			mostRecentPastEntryText: await flatInnerText(entry, 300),
			itsChange: await rectOf(firstChange),
			viewportHeight: 740
		});
		await firstChange.click();
		await s.page.waitForTimeout(400);
		put('5-T3T4T5', 'T3 after the entry Change (press 2)', { presses: toVisits + 1, focus: await focused(s.page) });
		await arrive(s, camille);
		await line(s, 'visits');
		await section(s.page, 'visits').getByRole('button', { name: 'Add a Visit' }).click();
		await s.page.waitForTimeout(400);
		put('5-T3T4T5', 'T3 Add a Visit (press 2)', { presses: toVisits + 1, focus: await focused(s.page) });
		await arrive(s, camille);
		await tagHeader(s.page);
		await headerControl(s.page, 'Message the Client')().click();
		await settle(s.page, 600);
		const last = await s.page.evaluate(() => {
			const m = document.querySelector('section#messages');
			if (!m) return null;
			const items = [...m.querySelectorAll('li, article, [class*="message"]')].filter((element) => element.getBoundingClientRect().height > 0 && element.textContent.trim().length > 10);
			const lastItem = items.at(-1);
			const r = lastItem?.getBoundingClientRect();
			return lastItem ? { text: lastItem.textContent.replaceAll(/\s+/g, ' ').trim().slice(0, 200), top: Math.round(r!.top), bottom: Math.round(r!.bottom) } : null;
		});
		put('5-T3T4T5', 'T4 Message the Client (press 1, priya 375x740)', {
			presses: 1,
			url: s.page.url(),
			focus: await focused(s.page),
			newestMessage: last,
			replyField: await rectOf(section(s.page, 'messages').locator('textarea')),
			firstLine: await firstInnerLines(section(s.page, 'messages'), 3),
			viewportHeight: 740,
			caught: s.caught
		});
	});
	await withSession(browser, reaches, 'dee', 1280, 800, async (s) => {
		await arrive(s, camille);
		const toInvoices = await line(s, 'invoices');
		const owed = section(s.page, 'invoices').getByText('Owed', { exact: true }).first();
		put('5-T3T4T5', 'T5 Owed after Invoices line (dee 1280x800)', { presses: toInvoices, owedLabel: await rectOf(owed), firstLines: await linesOf(section(s.page, 'invoices').innerText(), 8) });
		const rp = section(s.page, 'invoices').getByRole('button', { name: 'Record payment' }).filter({ visible: true });
		await rp.first().click();
		await s.page.waitForTimeout(500);
		put('5-T3T4T5', 'T5 Record payment first field (dee 1280x800)', { presses: toInvoices + 1, focus: await focused(s.page), form: await describeOpen(s.page) });
	});
}

async function readRefusal(s: Session) {
	return s.page.evaluate((marker) => {
		const isVisible = (element: Element) => element.getBoundingClientRect().height > 0;
		const text = (n: Element | null) => (n?.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
		const fields = [...document.querySelectorAll('input:not([type=hidden]), textarea')].filter((element) => isVisible(element)) as HTMLInputElement[];
		const typed = fields.filter((f) => f.value.includes(marker)).map((f) => (f.labels?.[0] ? text(f.labels[0]) : f.name || f.id));
		const fieldNameOf = (f: Element) => {
			const labelled = (f as HTMLInputElement).labels?.[0];
			if (labelled) return text(labelled);
			const legend = f.closest('fieldset')?.querySelector('legend');
			return legend ? text(legend) : f.getAttribute('name') || f.id || f.getAttribute('aria-label') || f.tagName.toLowerCase();
		};
		const pointsAtAnError = (f: Element) =>
			(f.getAttribute('aria-describedby') ?? '')
				.split(' ')
				.some((id) => id !== '' && /error/i.test(document.querySelector(`#${CSS.escape(id)}`)?.className.toString() ?? '') && text(document.querySelector(`#${CSS.escape(id)}`)) !== '');
		const invalid = [...document.querySelectorAll('[aria-invalid="true"], [aria-describedby]')]
			.filter((f) => isVisible(f) && (f.getAttribute('aria-invalid') === 'true' || pointsAtAnError(f)))
			.map((f) => ({ field: fieldNameOf(f), describedBy: (f.getAttribute('aria-describedby') ?? '').split(' ').map((id) => text(id ? document.querySelector(`#${CSS.escape(id)}`) : null)).filter(Boolean) }));
		const alerts = [...document.querySelectorAll('[role="alert"], [role="status"], .error-summary, [class*="ErrorSummary"], [class*="notice"], [class*="error-message"]')]
			.filter((element) => isVisible(element))
			.map((a) => ({ role: a.getAttribute('role') ?? '', cls: (a.getAttribute('class') ?? '').slice(0, 60), text: text(a).slice(0, 300) }))
			.filter((a) => a.text);
		return { typedStillThere: typed, invalid, alerts };
	}, s.marker);
}

async function fieldValue(f: Locator, type: string, label: string, stamp: number, marker: string) {
	if (type === 'date' && /received|paid/i.test(label)) return new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
	const part = new Map([['Month', '1'], ['Day', '15'], ['Year', '2027']]).get(label);
	if (part) return part;
	const day = `2027-01-${String(14 + stamp).padStart(2, '0')}`;
	if (type === 'date') return day;
	if (type === 'time') return '10:00';
	if (type === 'number') return '12';
	if (type === 'email') return 'evidence@sim.doula.cloud';
	if (type === 'datetime-local') return `${day}T10:00`;
	if (/decimal|numeric/i.test((await f.getAttribute('inputmode')) ?? '')) return '12.00';
	return marker;
}

// The open dialog, else the form holding focus, else the last visible form on the page (a form that left focus on body has no focused ancestor).
async function scopeOf(s: Session) {
	if (await s.page.locator('dialog[open]').count()) return s.page.locator('dialog[open]');
	const focusedForm = s.page.locator('form').filter({ has: s.page.locator(':focus') });
	if (await focusedForm.count()) return focusedForm.first();
	return s.page.locator('main form:visible').last();
}

async function fillForm(s: Session) {
	const scope = await scopeOf(s);
	const fields = scope.locator('input:visible, textarea:visible');
	const filled: string[] = [];
	// One choice in each radio group and each select, so the browser-side checks let the save go out.
	const radioNames = await scope.locator('input[type=radio]:visible').evaluateAll((rs) => [...new Set(rs.map((r) => (r as HTMLInputElement).name))]);
	for (const name of radioNames) {
		const checked = await scope.locator(`input[type=radio][name="${name}"]:checked`).count();
		if (!checked) {
			await orElse(scope.locator(`input[type=radio][name="${name}"]`).first().check({ force: true }), undefined);
			filled.push(`radio ${name}`);
		}
	}
	const selects = scope.locator('select:visible');
	for (let index = 0; index < (await selects.count()); index++) {
		const options = await selects.nth(index).locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
		if (options[0] && !(await selects.nth(index).inputValue())) {
			await orElse(selects.nth(index).selectOption(options[0]), []);
			filled.push(`select=${options[0]}`);
		}
	}
	let stamp = 0;
	for (let index = 0; index < (await fields.count()); index++) {
		const f = fields.nth(index);
		const type = (await f.getAttribute('type')) ?? 'text';
		if (['radio', 'checkbox', 'search', 'hidden', 'submit', 'button', 'file'].includes(type)) continue;
		if (!(await f.isEditable())) continue;
		stamp++;
		const label = await f.evaluate((element) => ((element as HTMLInputElement).labels?.[0]?.textContent ?? element.getAttribute('aria-label') ?? '').trim());
		const value = await fieldValue(f, type, label, stamp, s.marker);
		try {
			await f.fill(value);
			filled.push(`${type}=${value}`);
		} catch {
			/*
			skip
			*/
		}
	}
	return filled;
}

async function submit(s: Session) {
	const scope = await scopeOf(s);
	const buttons = scope.locator('button:visible');
	const names: string[] = [];
	for (let index = 0; index < (await buttons.count()); index++) names.push(((await buttons.nth(index).textContent()) ?? '').trim());
	const submitButton = scope.locator('button[type="submit"]:visible').first();
	const target = (await submitButton.count()) ? submitButton : buttons.filter({ hasNotText: /^\s*(close|cancel)\s*$/i }).first();
	const name = ((await target.textContent()) ?? '').trim();
	await target.click();
	await s.page.waitForTimeout(700);
	return { pressed: name, buttons: names };
}

async function fieldsNow(page: Page) {
	return page.evaluate(() => {
		const scope = document.querySelector('dialog[open]') ?? document.querySelector('main') ?? document.body;
		const text = (n: Element | null) => (n?.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
		return [...scope.querySelectorAll('input:not([type=hidden]):not([type=radio]):not([type=checkbox]), textarea, select')]
			.filter((field) => field.getBoundingClientRect().height > 0)
			.map((field) => {
				const element = field as HTMLInputElement;
				return { label: (element.labels?.[0] ? text(element.labels[0]) : (element.getAttribute('aria-label') ?? element.name)).slice(0, 60), value: element.value.slice(0, 80) };
			})
			.filter((field) => field.value !== '');
	});
}

async function invalidNow(page: Page) {
	return page.evaluate(() => {
		const scope = document.querySelector('dialog[open]') ?? document.querySelector('main') ?? document.body;
		return [...scope.querySelectorAll('input:invalid, textarea:invalid, select:invalid')]
			.filter((field) => field.getBoundingClientRect().height > 0)
			.map((field) => `${(field as HTMLInputElement).name || field.id}: ${(field as HTMLInputElement).validationMessage}`);
	});
}

async function summaryNow(page: Page) {
	return page.evaluate(() => {
		const text = (n: Element | null) => (n?.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
		const box = [...document.querySelectorAll('[role="alert"], [role="group"][aria-labelledby], .error-summary, [class*="error-summary"], [class*="ErrorSummary"], [class*="notice"]')].find((element) => element.getBoundingClientRect().height > 0 && text(element) !== '');
		if (!box) return null;
		const active = document.activeElement;
		return {
			role: box.getAttribute('role'),
			heading: text(box.querySelector('h2, h3, h4, strong')),
			lines: [...box.querySelectorAll('li, a, p')].map((item) => `${text(item)}${item.getAttribute('href') ? ` -> ${item.getAttribute('href')}` : ''}`).slice(0, 8),
			text: text(box).slice(0, 300),
			hasFocus: active === box || box.contains(active) || (active?.contains(box) ?? false),
			focusIsTheBox: active === box || (active?.contains(box) ?? false)
		};
	});
}

async function s6(browser: Browser, reaches: Map<ReaderName, Reach>) {
	const saves: { key: string; reader: ReaderName; client: string; pane?: string; firstKey?: string; open: (s: Session) => Promise<void> }[] = [
		{ key: 'Add a Visit', reader: 'priya', client: camille, pane: 'visits', open: async (s) => section(s.page, 'visits').getByRole('button', { name: 'Add a Visit' }).click() },
		{ key: "a Visit's notes (Change)", reader: 'priya', client: camille, pane: 'visits', open: async (s) => earlierVisits(s.page).getByRole('button', { name: /^Change the Visit/ }).first().click() },
		{ key: 'the reply', reader: 'priya', client: camille, pane: 'messages', open: async (s) => section(s.page, 'messages').locator('textarea').click() },
		{ key: 'a Care Plan answer (Add)', reader: 'priya', client: camille, pane: 'care-plan', open: async (s) => section(s.page, 'care-plan').getByRole('button', { name: /^Add/ }).first().click() },
		{
			key: 'Record payment (Dee)',
			reader: 'dee',
			client: camille,
			pane: 'invoices',
			open: async (s) => section(s.page, 'invoices').getByRole('button', { name: 'Record payment' }).first().click()
		},
		{ key: 'the due date dialog', reader: 'renata', client: camille, open: async (s) => headerControl(s.page, 'Change due date')().click() },
		{ key: 'the gap form (Add time away)', reader: 'renata', client: camille, pane: 'on-call', open: async (s) => {
			await openTimeAway(s);
			await inTimeAway(s.page, 'Add time away')().click();
		} },
		{ key: 'Offer this work (Tamsin)', reader: 'renata', client: 'Tamsin Reyes', pane: 'offers', firstKey: 'staffId', open: async (s) => section(s.page, 'offers').getByRole('button', { name: 'Offer this work' }).click() },
		{ key: 'Record fee payment (Reese)', reader: 'renata', client: 'Reese Bishop', pane: 'doula-fees', open: async (s) => section(s.page, 'doula-fees').getByRole('button', { name: /^Record fee payment/ }).click() }
	];
	for (const save of saves) {
		try {
			const value = await withSession(browser, reaches, save.reader, 1280, 800, async (s) => {
				s.marker = `EVIDENCE-${save.key.replaceAll(/\W+/g, '').slice(0, 10)}`;
				await arrive(s, save.client);
				await tagHeader(s.page);
				if (save.pane) await line(s, save.pane);
				await save.open(s);
				await s.page.waitForTimeout(500);
				const out: Record<string, unknown> = { reader: save.reader, client: save.client, width: 1280, marker: s.marker, filled: await fillForm(s) };
				s.firstFieldKey = save.firstKey;
				out.firstFieldKeyAnswered = save.firstKey ?? '(the first key of the posted body)';
				const typedBefore = await fieldsNow(s.page);
				out.typedBeforeSubmit = typedBefore;
				out.browserChecksBeforeSubmit = await invalidNow(s.page);
				for (const status of [400, 403]) {
					s.queue.push({ kind: 'status', status });
					const sentBefore = s.caught.length;
					let pressed = await submit(s);
					for (let step = 0; step < 2 && pressed.pressed === 'Continue' && s.caught.length === sentBefore; step++) pressed = await submit(s);
					const typedAfter = await fieldsNow(s.page);
					out[`refused ${status}`] = {
						...pressed,
						requestReachedTheScript: s.caught.length > sentBefore,
						focus: await focused(s.page),
						typedAfter,
						typedKept: typedBefore.length > 0 && typedBefore.every((before) => typedAfter.some((after) => after.label === before.label && after.value === before.value)),
						typedLost: typedBefore.filter((before) => typedAfter.every((after) => !(after.label === before.label && after.value === before.value))),
						summary: await summaryNow(s.page),
						...(await readRefusal(s)),
						dialogOpen: await anyVisible(s.page, 'dialog[open]')
					};
					await s.page.screenshot({ path: `${outputDirectory}/shots/9b-${save.key.replaceAll(/\W+/g, '-').slice(0, 30)}-${status}.png` });
				}
				out.caught = s.caught;
				return out;
			});
			put('6-9b', save.key, value);
		} catch (error) {
			put('6-9b', save.key, { error: String(error).slice(0, 200) });
			notGathered.push(`9b ${save.key}: ${String(error).slice(0, 120)}`);
		}
	}
}

const NEXT_PAGE = /[?&]cursor=|\/visits\/list$/;

async function s7(browser: Browser, reaches: Map<ReaderName, Reach>) {
	const lists = [
		{ key: 'Show earlier Visits (Morgan Calloway)', client: 'Morgan Calloway', pane: 'visits', button: 'Show earlier Visits', count: 'button:has-text("Reassign"), button:has-text("Write notes")' },
		{ key: 'Show earlier Messages (Camille)', client: camille, pane: 'messages', button: /^(All messages|Load older messages|Show earlier Messages)$/, count: 'li' },
		{ key: "Activity's Load more (Camille)", client: camille, pane: 'activity', button: 'Load more', count: 'time' }
	];
	for (const list of lists) {
		for (const refusal of [{ kind: 'status', status: 500 }, { kind: 'abort' }] as Refusal[]) {
			const key = `${list.key} ${refusal.kind === 'abort' ? 'aborted' : '500'}`;
			try {
				const value = await withSession(browser, reaches, 'renata', 1280, 800, async (s) => {
					await arrive(s, list.client);
					await line(s, list.pane);
					const sec = section(s.page, list.pane);
					const rowsBefore = await sec.locator(list.count).filter({ visible: true }).count();
					const textBefore = await sec.innerText();
					s.getPattern = NEXT_PAGE;
					s.getHoldMs = 700;
					const getsBeforePress = s.gets.filter((g) => NEXT_PAGE.test(g)).length;
					const presses: { press: number; rowsBefore: number; rowsAfter: number; nextPageGetSent: boolean }[] = [];
					let whileHeld: unknown;
					for (let press = 1; press <= 6; press++) {
						const button = sec.getByRole('button', { name: list.button }).filter({ visible: true });
						if (!(await button.count())) break;
						const rowsBeforePress = await sec.locator(list.count).filter({ visible: true }).count();
						const sentBefore = s.caught.filter((c) => c.method === 'GET').length;
						s.getRefusal = refusal;
						s.pressedAt = Date.now();
						await button.first().click();
						await s.page.waitForTimeout(350);
						const held = { words: await flatInnerText(sec, 400), buttons: await sec.getByRole('button').evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().height > 0).map((b) => `${b.textContent.trim()}${b.hasAttribute('disabled') || b.getAttribute('aria-busy') === 'true' ? ' [busy]' : ''}`).slice(-4)) };
						await s.page.waitForTimeout(1500);
						const isSent = s.caught.filter((c) => c.method === 'GET').length > sentBefore;
						presses.push({ press, rowsBefore: rowsBeforePress, rowsAfter: await sec.locator(list.count).filter({ visible: true }).count(), nextPageGetSent: isSent });
						if (isSent) {
							whileHeld = held;
							break;
						}
					}
					const rowsAfter = await sec.locator(list.count).filter({ visible: true }).count();
					const textAfter = await sec.innerText();
					const added = textAfter.split('\n').filter((l) => l.trim() !== '' && !textBefore.includes(l.trim()));
					const shown = await s.page.evaluate((id) => {
						const root = document.querySelector(`section#${id}`)!;
						return [...root.querySelectorAll('[role="alert"], [role="status"], [class*="notice"], [class*="error"]')]
							.filter((element) => element.getBoundingClientRect().height > 0)
							.map((element) => {
								const r = element.getBoundingClientRect();
								return { text: element.textContent.replaceAll(/\s+/g, ' ').trim().slice(0, 200), role: element.getAttribute('role'), top: Math.round(r.top), bottom: Math.round(r.bottom) };
							});
					}, list.pane);
					const buttonStill = await rectOf(sec.getByRole('button', { name: list.button }));
					await s.page.screenshot({ path: `${outputDirectory}/shots/9c-${list.pane}-${refusal.kind}.png` });
					const tryAgain = await sec.getByRole('button', { name: /try again/i }).filter({ visible: true }).count();
					const refusedRequests = s.caught.filter((c) => c.method === 'GET');
					return {
						reader: 'renata',
						width: 1280,
						nextPageGetSent: refusedRequests.length > 0,
						refusedRequest: refusedRequests,
						unrefusedGetArmed: s.getRefusal !== undefined,
						cursorGetsPassedThroughBeforePress: getsBeforePress,
						pressesUntilTheNextPageWasAsked: presses,
						rowsBefore: presses.at(-1)?.rowsBefore ?? rowsBefore,
						rowsAtArrival: rowsBefore,
						rowsAfter,
						rowsKept: rowsAfter >= (presses.at(-1)?.rowsBefore ?? rowsBefore),
						whileHeld,
						wordsAdded: added.slice(0, 6),
						alertsInSection: shown,
						tryAgainButtons: tryAgain,
						buttonAfter: buttonStill,
						sectionTextAfter: textAfter.replaceAll(/\s+/g, ' ').slice(-400)
					};
				});
				put('7-9c', key, value);
			} catch (error) {
				put('7-9c', key, { error: String(error).slice(0, 200) });
				notGathered.push(`9c ${key}: ${String(error).slice(0, 120)}`);
			}
		}
	}
}

async function clientsListRun(s: Session) {
	const log: Record<string, unknown> = { reader: 'renata', width: 1280, k: 3, backsPressed: 5 };
	put('8-3a', 'Clients list: Boyd applied, then Millie Boyd, the Care card, 3 sections, 5 Backs (renata 1280)', log);
	const nameField = s.page.getByRole('searchbox', { name: 'Find a Client by name' });
	const switches = s.page.getByRole('main').getByRole('checkbox');
	const appliedTags = async () => {
		const names: string[] = [];
		const drawn = await switches.all();
		for (const control of drawn) if (await control.isChecked()) names.push(await nameOf(control));
		return names;
	};
	await s.page.goto(`${baseUrl}/practices/${s.reach.practiceId}/clients`);
	await settle(s.page, 800);
	await s.page.waitForTimeout(2000);
	await s.page.getByRole('checkbox', { name: 'Owes money' }).click();
	await settle(s.page, 1000);
	log.urlAfterCheckbox = s.page.url();
	log.addressFilter = { control: 'checkbox "Owes money" (applies when changed)', urlAfter: s.page.url() };
	await nameField.fill('Boyd');
	log.typed = { field: await nameField.inputValue(), urlBeforeApply: s.page.url() };
	await s.page.getByRole('button', { name: 'Search', exact: true }).click();
	await settle(s.page, 1200);
	log.afterApply = { url: s.page.url(), appliedTags: await appliedTags(), rows: await s.page.locator('main a[href*="/clients/"]').evaluateAll((links) => links.map((link) => link.textContent.trim()).filter(Boolean).slice(0, 8)) };
	const listUrl = s.page.url();
	await s.page.waitForTimeout(1500);
	log.answeredByTheScript = s.caught;
	log.listWordsAfterApply =await flatInnerText(s.page.locator('main'), 400);
	await s.page.screenshot({ path: `${outputDirectory}/shots/3a-after-apply.png` });
	await s.page.getByRole('link', { name: camille }).first().waitFor({ state: 'visible', timeout: 15_000 });
	await s.page.getByRole('link', { name: camille }).first().click();
	await s.page.waitForURL(/\/clients\/[0-9a-f-]{36}$/, { timeout: 15_000 });
	await settle(s.page, 800);
	log.clientRecordUrl = s.page.url();
	const carePicks = s.page.locator('main a[href*="/engagements/"]').filter({ hasText: /\S/ });
	log.careCardLink = { name: await nameOf(carePicks.first()), href: await carePicks.first().getAttribute('href') };
	await carePicks.first().click();
	await waitForPanels(s.page);
	await settle(s.page, 600);
	log.engagementRecordUrl = s.page.url();
	const drawnIds = await lineIds(s.page);
	const picked: string[] = [];
	for (const id of drawnIds.slice(1, 4)) {
		await line(s, id);
		picked.push(s.page.url());
	}
	log.sectionsPicked = picked;
	const backs: { press: number; url: string; focus?: unknown }[] = [];
	for (let index = 1; index <= 5; index++) {
		await s.page.goBack();
		await settle(s.page, 700);
		backs.push({ press: index, url: s.page.url() });
	}
	log.afterEachBack = backs;
	log.atTheEnd = {
		url: s.page.url(),
		backOnTheList: s.page.url().split(/[?#]/, 1).join('').endsWith('/clients'),
		sameAddressAsAfterApply: s.page.url() === listUrl,
		urlFilter: new URL(s.page.url()).search,
		appliedTags: await appliedTags(),
		nameFieldValue: await orElse(nameField.inputValue(), '(no name field)'),
		focus: await focused(s.page),
		rows: await s.page.locator('main a[href*="/clients/"]').evaluateAll((links) => links.map((link) => link.textContent.trim()).filter(Boolean).slice(0, 8))
	};
	put('8-3a', 'Clients list: Boyd applied, then Millie Boyd, the Care card, 3 sections, 5 Backs (renata 1280)', log);
}

async function s8(browser: Browser, reaches: Map<ReaderName, Reach>) {
	await withSession(browser, reaches, 'renata', 1280, 800, async (s) => {
		const pid = s.reach.practiceId;
		try {
			await clientsListRun(s);
		} catch (error) {
			put('8-3a', 'Clients list run', { error: String(error).slice(0, 300) });
			notGathered.push(`3a Clients list: ${String(error).slice(0, 200)}`);
		}
		const list = s.page.getByRole('main');
		const starts: { key: string; filter: Locator; record: Locator }[] = [
			{ key: 'On call', filter: list.getByRole('checkbox', { name: 'Needing cover' }), record: list.getByRole('list', { name: /^Births on call/ }).getByRole('link').first() },
			{ key: 'Contracts', filter: list.getByRole('region', { name: 'Not signed' }).getByRole('link').first(), record: s.page.getByRole('link', { name: 'Open record' }).filter({ visible: true }).first() }
		];
		for (const start of starts) {
			try {
				const log: Record<string, unknown> = {};
				await s.page.goto(`${baseUrl}/practices/${pid}/clients`);
				await settle(s.page);
				await s.page.getByRole('link', { name: start.key, exact: true }).first().click();
				await settle(s.page, 800);
				const search = s.page.getByRole('searchbox').filter({ visible: true });
				await start.filter.waitFor({ state: 'visible', timeout: 10_000 });
				log.filter = `link "${await nameOf(start.filter)}" ${await start.filter.getAttribute('href')}`;
				await start.filter.click();
				await settle(s.page, 800);
				log.listUrl = s.page.url();
				const { record } = start;
				if (!(await record.count())) {
					log.error = 'no record link on the list';
					put('8-3a', start.key, log);
					continue;
				}
				log.recordLink = ((await record.textContent()) ?? '').trim().slice(0, 60);
				await record.click();
				await waitForRecord(s.page);
				await settle(s.page, 500);
				log.recordUrl = s.page.url();
				log.ariaCurrentOnRecord = await s.page.evaluate(() => [...document.querySelectorAll('[aria-current]')].map((element) => `${element.textContent.trim().slice(0, 30)}=${element.getAttribute('aria-current')}`));
				const drawnIds = await lineIds(s.page);
				const picked: string[] = [];
				for (const id of drawnIds.slice(1, 4)) {
					await line(s, id);
					picked.push(s.page.url());
				}
				log.picked = picked;
				const backs: string[] = [];
				for (let index = 0; index < 4; index++) {
					await s.page.goBack();
					await settle(s.page, 600);
					backs.push(s.page.url());
				}
				log.afterEachBack = backs;
				log.searchValueAtEnd = (await search.count()) ? await orElse(search.first().inputValue(), '') : 'no searchbox';
				put('8-3a', `${start.key} (renata 1280)`, log);
			} catch (error) {
				put('8-3a', start.key, { error: String(error).slice(0, 200) });
				notGathered.push(`3a ${start.key}: ${String(error).slice(0, 120)}`);
			}
		}
		// 3c
		try {
			await arrive(s, camille);
			await line(s, 'birth-plan');
			await section(s.page, 'birth-plan').getByRole('link', { name: 'Print or save as a PDF' }).click();
			await settle(s.page, 800);
			const planUrl = s.page.url();
			const links = await s.page.evaluate(() => [...document.querySelectorAll('main a[href]')].map((a) => `${a.textContent.replaceAll(/\s+/g, ' ').trim()} -> ${a.getAttribute('href')}`).slice(0, 10));
			const back = s.page.locator('main a[href*="birth-plan"], main a[href*="/engagements/"]').first();
			let landed: unknown = 'no link back found';
			if (await back.count()) {
				const name = ((await back.textContent()) ?? '').trim();
				await back.click();
				await orElse(waitForRecord(s.page, 15_000), undefined);
				await settle(s.page, 500);
				landed = { pressed: name, url: s.page.url(), openSection: await s.page.evaluate(() => globalThis.recordOnScreen.openSection()?.id ?? null) };
			}
			put('8-3a', '3c Birth Plan page (renata 1280)', { planUrl, links, landed });
		} catch (error) {
			put('8-3a', '3c', { error: String(error).slice(0, 200) });
		}
	});
}

async function s9(browser: Browser, reaches: Map<ReaderName, Reach>) {
	await withSession(browser, reaches, 'renata', 1280, 800, async (s) => {
		await arrive(s, camille);
		await line(s, 'activity');
		const sec = section(s.page, 'activity');
		const entries = async () =>
			s.page.evaluate(() => {
				const root = document.querySelector('section#activity')!;
				return (root as HTMLElement).innerText.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30);
			});
		const options = await sec.getByRole('link').evaluateAll((ls) => ls.map((l) => ({ name: l.textContent.trim(), href: l.getAttribute('href'), current: l.getAttribute('aria-current') })));
		const times = await sec.evaluate((root) => ({
			timeWithDatetime: root.querySelectorAll('time[datetime]').length,
			timeWithout: root.querySelectorAll('time:not([datetime])').length,
			samples: [...root.querySelectorAll('time')].slice(0, 4).map((t) => `${t.textContent.trim()} [${t.getAttribute('datetime')}]`)
		}));
		put('9-T6', 'filter options and All (renata 1280, presses: line=1)', { options, first: await entries(), times });
		for (const name of ['Money', 'Doulas']) {
			const before = s.gets.length;
			await sec.getByRole('link', { name, exact: true }).click();
			await settle(s.page, 800);
			put('9-T6', `${name} (press 2)`, { requests: s.gets.slice(before).filter((g) => g.includes('activity')), url: s.page.url(), first: await entries() });
		}
		// Search each filter's loaded text, then with Load more, for the three answers.
		const find = async (label: string) => {
			const entryLines = await entries();
			const text = entryLines.join(' | ');
			return { label, text: text.slice(0, 1500) };
		};
		const hunts = new Map<string, unknown>();
		for (const [filterName, patterns] of [
			['Money', [/sent/i]],
			['Doulas', [/Bethany/i, /Put on this work.*Bethany/i, /gap/i]],
			['All', [/Put on this work.*Bethany/i, /Contract sent/i, /gap/i]]
		] as [string, RegExp[]][]) {
			await sec.getByRole('link', { name: filterName, exact: true }).click();
			await settle(s.page, 800);
			let presses = 2;
			let isExhausted = false;
			for (let round = 0; !isExhausted && round < 4; round++) {
				const lines = await sec.evaluate((root) => (root as HTMLElement).innerText.split('\n').map((l) => l.trim()).filter(Boolean));
				for (const pattern of patterns) {
					const index = lines.findIndex((l) => pattern.test(l));
					if (index !== -1 && !hunts.has(`${filterName} ${pattern}`)) hunts.set(`${filterName} ${pattern}`, { presses, entry: lines.slice(Math.max(0, index - 1), index + 3) });
				}
				const more = sec.getByRole('button', { name: 'Load more' }).filter({ visible: true });
				if (await more.count()) {
					await more.click();
					await settle(s.page, 800);
					presses++;
				} else isExhausted = true;
			}
		}
		put('9-T6', 'hunts (first matching entry, presses from arrival)', { ...Object.fromEntries(hunts), note: await find('last filter state') });
	});
}

const INVALID = 'x-not-a-valid-value';
const IDENTIFYING = /date|id$|ids$|outcome|kind|status|state|type|phase|^to$/i;

// A copy of the body the page sent, with every string made one no field accepts and every number made -1. Empty when nothing in it names an enum, a date or an id, because a free-text field would accept it.
function invalidatedBody(body: string) {
	try {
		const parsed = JSON.parse(body) as Record<string, unknown>;
		const keys = Object.keys(parsed);
		if (keys.every((key) => !(IDENTIFYING.test(key) && typeof parsed[key] === 'string'))) return;
		return JSON.stringify(Object.fromEntries(keys.map((key) => [key, typeof parsed[key] === 'string' ? INVALID : (typeof parsed[key] === 'number' ? -1 : parsed[key])])));
	} catch {
		return;
	}
}

async function answerFor(reach: Reach, method: string, path: string, data: string) {
	const context = await request.newContext();
	try {
		const response = await context.fetch(`${API_URL}${path}`, { method, data, headers: { Cookie: `__session=${reach.cookie}`, Origin: baseUrl, 'Content-Type': 'application/json' } });
		const text = await response.text();
		return { status: response.status(), body: text.slice(0, 300) };
	} finally {
		await context.dispose();
	}
}

async function s10(browser: Browser, reaches: Map<ReaderName, Reach>) {
	const renata = reaches.get('renata')!;
	await withSession(browser, reaches, 'priya', 1280, 800, async (priya) => {
		await arrive(priya, camille);
		await tagHeader(priya.page);
		const drawn = await priya.page.locator('[data-ev-h]').evaluateAll((controls) => controls.map((control) => (control as HTMLElement).dataset.evH ?? ''));
		put('10-5b', 'acts drawn in the header for Priya on Millie Boyd (1280x800)', drawn);
		const acts = drawn.map((entry) => entry.replace(/^\d+:/, '')).filter((name) => name !== '' && name !== 'Message the Client' && !/^\(?\d|^Call /.test(name));
		for (const [index, name] of acts.entries()) {
			const out: Record<string, unknown> = { reader: 'priya', client: camille, act: name };
			try {
				await withSession(browser, reaches, 'priya', 1280, 800, async (s) => {
					s.marker = 'EVIDENCE-5B';
					s.page.setDefaultTimeout(5000);
					await arrive(s, camille);
					await tagHeader(s.page);
					await headerControl(s.page, name, acts.slice(0, index).filter((other) => other === name).length)().click();
					await s.page.waitForTimeout(500);
					out.opened = await describeOpen(s.page);
					const dialogButtons = await s.page.locator('dialog[open] button:visible').evaluateAll((buttons) => buttons.map((button) => button.textContent.trim()));
					out.dialogButtons = dialogButtons;
					const inner = dialogButtons.find((label) => /take .* off|put .* on|put me on/i.test(label));
					if (inner) {
						await s.page.locator('dialog[open] button:visible', { hasText: inner }).first().click();
						await s.page.waitForTimeout(500);
						out.pressedInsideDialog = inner;
					}
					await fillForm(s);
					s.queue.push({ kind: 'status', status: 403 });
					await orElse(submit(s), undefined);
					const sent = s.caught.find((entry) => entry.method !== 'GET');
					out.pageSent = sent ? { method: sent.method, path: sent.path.replace(s.reach.practiceId, '{practice}'), body: sent.body } : null;
					if (!sent) {
						out.bffAnswer = 'the page sent nothing on submit (a browser-side check or a confirm stopped it); the grant is read from source';
						return;
					}
					const probeBody = invalidatedBody(sent.body);
					if (probeBody === undefined) {
						out.bffAnswer = 'no dry probe exists: the request has no enum, date or id field that can be made invalid, and a free-text body could save; the grant is read from source';
						return;
					}
					out.dryProbeBody = probeBody;
					out.asPriya = await answerFor(priya.reach, sent.method, sent.path, probeBody);
					out.asRenataControl = await answerFor(renata, sent.method, sent.path, probeBody);
					out.reading = (out.asPriya as { status: number }).status === 403 && (out.asRenataControl as { status: number }).status !== 403 ? 'the BFF refuses Priya this act (403) where it lets Renata reach validation' : ((out.asPriya as { status: number }).status === (out.asRenataControl as { status: number }).status ? `Priya and Renata get the same ${(out.asPriya as { status: number }).status}: the BFF read the body before the role, or both are granted; the grant is read from source` : 'the answers differ; read both');
				});
			} catch (error) {
				out.error = String(error).slice(0, 200);
				notGathered.push(`5b ${name}: ${String(error).slice(0, 120)}`);
			}
			put('10-5b', `act "${name}"`, out);
		}
	});
}

async function storesOnTheDevice(page: Page) {
	return page.evaluate(async () => {
		const databases = await indexedDB.databases();
		const counts: Record<string, unknown> = {};
		for (const database of databases) {
			if (!database.name) continue;
			try {
				counts[database.name] = await new Promise((resolve) => {
					const opening = indexedDB.open(database.name!);
					opening.addEventListener('error', () => resolve('could not open'));
					opening.onsuccess = () => {
						const database_ = opening.result;
						const names = [...database_.objectStoreNames];
						if (names.length === 0) return resolve({});
						const transaction = database_.transaction(names, 'readonly');
						const result: Record<string, number> = {};
						for (const store of names) {
							const counting = transaction.objectStore(store).count();
							counting.onsuccess = () => (result[store] = counting.result);
						}
						transaction.oncomplete = () => {
							database_.close();
							resolve(result);
						};
					};
				});
			} catch {
				counts[database.name] = 'unreadable';
			}
		}
		const registrations = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : [];
		return {
			indexedDb: counts,
			localStorageKeys: Object.keys(localStorage),
			sessionStorageKeys: Object.keys(sessionStorage),
			cacheNames: 'caches' in globalThis ? await caches.keys() : [],
			serviceWorkerRegistrations: registrations.length,
			onLine: navigator.onLine
		};
	});
}

async function s11(browser: Browser, reaches: Map<ReaderName, Reach>) {
	await withSession(browser, reaches, 'priya', 375, 740, async (s) => {
		await arrive(s, camille);
		const stores = { before: await storesOnTheDevice(s.page) };
		await line(s, 'visits');
		const visits = section(s.page, 'visits');
		const opener = earlierVisits(s.page).getByRole('button', { name: /^Change the Visit/ }).filter({ visible: true }).first();
		await opener.click();
		await s.page.waitForTimeout(500);
		const note = 'EVIDENCE offline Visit note';
		await s.page.locator('textarea:visible').first().fill(note);
		s.isOffline = true;
		await s.context.setOffline(true);
		const visitBefore = await flatInnerText(visits, 600);
		const visitCaught = s.caught.length;
		const pressed = await submit(s);
		await s.page.waitForTimeout(1500);
		await s.page.screenshot({ path: `${outputDirectory}/shots/offline-visit-note.png` });
		put('11-offline', 'a Visit note written with no signal (priya 375x740)', {
			noteTyped: note,
			...pressed,
			focus: await focused(s.page),
			summary: await summaryNow(s.page),
			noteStillInField: await orElse(s.page.locator('textarea:visible').first().inputValue(), '(field gone)'),
			wordsAfter: await flatInnerText(visits, 700),
			wordsBefore: visitBefore,
			requestsAttempted: s.caught.slice(visitCaught),
			storedOnTheDevice: await storesOnTheDevice(s.page)
		});
		s.isOffline = false;
		await s.context.setOffline(false);
		await arrive(s, camille);
		await line(s, 'messages');
		const messages = section(s.page, 'messages');
		const reply = messages.locator('textarea').filter({ visible: true });
		const reading: Record<string, unknown> = {};
		try {
			await reply.fill('EVIDENCE offline Message');
			s.isOffline = true;
			await s.context.setOffline(true);
			const caughtBefore = s.caught.length;
			const before = await flatInnerText(messages, 600);
			const sendButton = messages.getByRole('button', { name: /send/i }).filter({ visible: true }).first();
			reading.pressed = await nameOf(sendButton);
			await sendButton.click();
			await s.page.waitForTimeout(1500);
			await s.page.screenshot({ path: `${outputDirectory}/shots/offline-message.png` });
			Object.assign(reading, {
				focus: await focused(s.page),
				summary: await summaryNow(s.page),
				replyStillInField: await orElse(reply.inputValue(), '(field gone)'),
				wordsBefore: before,
				wordsAfter: await flatInnerText(messages, 700),
				requestsAttempted: s.caught.slice(caughtBefore),
				storedOnTheDevice: await storesOnTheDevice(s.page)
			});
		} catch (error) {
			reading.error = String(error).slice(0, 200);
			notGathered.push(`offline Message: ${String(error).slice(0, 120)}`);
		}
		put('11-offline', 'a Message written with no signal (priya 375x740)', { ...reading, storesBeforeAnyWrite: stores.before });
	});
}

// ---- T7: Lena's acts on Morgan Grier, each probed with a request that passes the gate and fails validation ----
interface Routed {
	method: string;
	path: string;
}

function routed<R extends keyof BffRoutes>(route: R, parameters: RouteParameters<R>): Routed {
	return { method: route.split(' ', 1).join(''), path: bffPath(route, parameters) };
}

async function asReader(reach: Reach, { method, path }: Routed, data?: object) {
	const context = await request.newContext();
	try {
		const response = await context.fetch(`${API_URL}${path}`, {
			method,
			data: data === undefined ? undefined : JSON.stringify(data),
			headers: { Cookie: `__session=${reach.cookie}`, Origin: baseUrl, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }
		});
		const text = await response.text();
		let parsed: { message?: string; details?: unknown } = {};
		try {
			parsed = JSON.parse(text) as typeof parsed;
		} catch {
			parsed = { message: text.slice(0, 200) };
		}
		return { status: response.status(), message: String(parsed.message ?? ''), details: JSON.stringify(parsed.details ?? {}), json: parsed as Record<string, unknown> };
	} finally {
		await context.dispose();
	}
}

interface T7Act extends Routed {
	act: string;
	drawnPattern: RegExp;
	isRefusedForLena: boolean;
	body?: object;
}

async function s12(browser: Browser, reaches: Map<ReaderName, Reach>) {
	const lena = reaches.get('lena');
	const engagementId = lena?.engagements.get('Morgan Grier');
	const clientId = lena?.clientIds.get('Morgan Grier');
	if (!lena || !engagementId || !clientId) {
		notGathered.push('T7: Lena has no Morgan Grier Engagement');
		return;
	}
	const names = await withSession(browser, reaches, 'lena', 375, 740, async (s) => {
		await arrive(s, 'Morgan Grier');
		await tagHeader(s.page);
		const tagged = await s.page.locator('[data-ev-h]').evaluateAll((controls) => controls.map((control) => (control as HTMLElement).dataset.evH ?? ''));
		const found = tagged.map((entry) => `header: ${entry.replace(/^\d+:/, '')}`);
		const controlsIn = async (root: Locator, where: string) => {
			const drawn = await root.evaluate((element) =>
				[...element.querySelectorAll('button, a[href]')]
					.filter((control) => control.getBoundingClientRect().height > 0)
					.map((control) => (control.getAttribute('aria-label') ?? control.textContent).replaceAll(/\s+/g, ' ').trim())
			);
			for (const name of drawn) found.push(`${where}: ${name}`);
		};
		const ids = await sectionIds(s.page);
		for (const id of ids) {
			await line(s, id);
			await controlsIn(section(s.page, id), id);
			await s.page.goBack();
			await waitForPanels(s.page, 10_000);
		}
		await s.page.getByRole('link', { name: 'Client record' }).click();
		await s.page.waitForURL(/\/clients\/[0-9a-f-]{36}$/);
		await settle(s.page, 800);
		await controlsIn(s.page.getByRole('main'), 'client record');
		return found;
	});
	put('12-T7', 'every Button and link drawn on Morgan Grier for Lena (375x740)', names);
	const engagement = { practiceId: lena.practiceId, engagementId };
	const session = await asReader(lena, routed('GET /api/staff/session', {}));
	const lenaId = textOf(session.json.staffId);
	type VisitRow = { visitId: string; staffId: string; staffName: string };
	const visits = await asReader(lena, routed('GET /api/practices/{practiceId}/engagements/{engagementId}/visits', engagement));
	const allVisits = [...((visits.json.upcoming as VisitRow[] | undefined) ?? []), ...((visits.json.items as VisitRow[] | undefined) ?? [])];
	const marisolVisit = allVisits.find((visit) => visit.staffName.startsWith('Marisol'));
	const onCall = await asReader(lena, routed('GET /api/practices/{practiceId}/engagements/{engagementId}/on-call', engagement));
	const gaps = (onCall.json.gaps as { id: string; staffId: string }[] | undefined) ?? [];
	const marisolGap = gaps.find((gap) => gap.staffId !== lenaId);
	const marisolId = marisolVisit?.staffId ?? marisolGap?.staffId ?? '';
	const carePlan = await asReader(lena, routed('GET /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}', { ...engagement, planType: 'care_plan' }));
	const marisolsVisit = { ...engagement, visitId: String(marisolVisit?.visitId) };
	const badTimes = { startsAt: '2030-01-02T10:00:00Z', endsAt: '2030-01-02T09:00:00Z' };
	const startPlan: T7Act[] =
		carePlan.status === 200
			? [{ act: 'Start the Care Plan (it exists, so a repeat start is refused 409 after the gate and writes nothing)', drawnPattern: /Start the (Care|Birth) Plan/, isRefusedForLena: false, ...routed('POST /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}', { ...engagement, planType: 'care_plan' }) }]
			: [];
	const acts: T7Act[] = [
		{ act: "Change or write notes on Marisol's Visit: the date", drawnPattern: /^visits: (Change|Write notes)/, isRefusedForLena: false, ...routed('PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/schedule', marisolsVisit), body: { scheduledAt: 'not-a-date' } },
		{ act: "Change or write notes on Marisol's Visit: the notes", drawnPattern: /^visits: (Change|Write notes)/, isRefusedForLena: false, ...routed('PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes', marisolsVisit), body: { notes: 5 } },
		{ act: 'Add a Visit', drawnPattern: /^visits: Add a Visit/, isRefusedForLena: false, ...routed('POST /api/practices/{practiceId}/engagements/{engagementId}/visits', engagement), body: { scheduledAt: 'not-a-date' } },
		{ act: 'Add time away (for herself)', drawnPattern: /^on-call: Add time away/, isRefusedForLena: false, ...routed('POST /api/practices/{practiceId}/engagements/{engagementId}/coverage-gaps', engagement), body: { staffId: lenaId, ...badTimes } },
		{ act: "Add Morgan's details", drawnPattern: /^client record: (Add|Edit) .*details/, isRefusedForLena: false, ...routed('PUT /api/practices/{practiceId}/clients/{clientId}', { practiceId: lena.practiceId, clientId }), body: { givenName: '' } },
		...startPlan,
		{ act: 'Message the Client', drawnPattern: /^header: Message the Client|^messages: Send/, isRefusedForLena: false, ...routed('POST /api/practices/{practiceId}/engagements/{engagementId}/messages', engagement), body: { body: '' } },
		{ act: 'Ask an Owner or Admin to void this Contract', drawnPattern: /^contract: Ask an Owner or Admin to void/, isRefusedForLena: false, ...routed('POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void-request', engagement), body: { reason: 'x'.repeat(121) } },
		{ act: 'Add time away for Marisol', drawnPattern: /^on-call: Add time away for/, isRefusedForLena: true, ...routed('POST /api/practices/{practiceId}/engagements/{engagementId}/coverage-gaps', engagement), body: { staffId: marisolId, ...badTimes } },
		{ act: "Change or Clear Marisol's time a Doula cannot be reached", drawnPattern: /^on-call: (Change|Clear) when .*cannot be reached/, isRefusedForLena: true, ...routed('PUT /api/practices/{practiceId}/engagements/{engagementId}/coverage-gaps/{gapId}', { ...engagement, gapId: String(marisolGap?.id) }), body: { staffId: marisolId, ...badTimes } },
		{ act: 'Change days', drawnPattern: /^on-call: Change days/, isRefusedForLena: true, ...routed('PUT /api/practices/{practiceId}/engagements/{engagementId}/on-call-days', engagement), body: { doulas: [{ staffId: lenaId, stretches: [{ from: 'not-a-date' }] }] } },
		{ act: 'Reassign a Visit to Marisol', drawnPattern: /^visits: Reassign/, isRefusedForLena: true, ...routed('PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}', marisolsVisit), body: { staffId: marisolId } },
		{ act: 'Void this Contract', drawnPattern: /^contract: Void this Contract/, isRefusedForLena: true, ...routed('POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void', engagement), body: {} },
		{ act: 'Change the care phase', drawnPattern: /^header: End care/, isRefusedForLena: true, ...routed('PATCH /api/practices/{practiceId}/engagements/{engagementId}/status', engagement), body: { status: 'not-a-status' } }
	];
	if (carePlan.status !== 200) {
		put('12-T7', 'Start the Care Plan', {
			act: 'Start the Care Plan',
			isDrawn: names.some((name) => name.startsWith('care-plan: Start the Care Plan')),
			probe: 'not sent: there is no Care Plan here yet, so a start would write one; the reading is the BFF\'s answer to a GET of it',
			status: carePlan.status,
			message: carePlan.message
		});
	}
	for (const act of acts) {
		if (act.path.includes('undefined')) {
			put('12-T7', act.act, { act: act.act, probe: 'not sent: an id it needs was not in the reads', method: act.method, path: act.path });
			notGathered.push(`T7 ${act.act}: no id to probe with`);
			continue;
		}
		const answer = await asReader(lena, act, act.body);
		const isDrawn = names.some((name) => act.drawnPattern.test(name));
		const isPass = act.isRefusedForLena ? !isDrawn && [403, 404].includes(answer.status) : isDrawn && [400, 409, 422].includes(answer.status);
		put('12-T7', act.act, {
			act: act.act,
			isDrawn,
			probe: `${act.method} ${act.path.replace(lena.practiceId, '{practice}').replace(engagementId, '{engagement}')}`,
			body: JSON.stringify(act.body ?? null),
			status: answer.status,
			message: answer.message,
			details: answer.details,
			expected: act.isRefusedForLena ? 'refused: 403 or 404, and not drawn' : 'granted: 400 (or 409), and drawn',
			isPass
		});
	}
}

// ---- 4g / T9: Tab through the thread to Send and back with the reply row docked; no focused control sits under the row ----
async function s13(browser: Browser, reaches: Map<ReaderName, Reach>) {
	for (const [width, height] of [
		[375, 740],
		[1280, 800]
	] as const) {
		await withSession(browser, reaches, 'renata', width, height, async (s) => {
			await arrive(s, camille);
			await line(s, 'messages');
			const hasFirst = await s.page.evaluate(() => {
				const area = document.querySelector('section#messages textarea');
				const form = area?.closest('form') ?? area?.parentElement;
				if (!area || !form) return false;
				const first = [...document.querySelectorAll('section#messages a[href], section#messages button, section#messages [tabindex="0"]')].find((element) => !form.contains(element) && element.getBoundingClientRect().height > 0) as HTMLElement | undefined;
				first?.focus();
				return first !== undefined;
			});
			const readFocus = () =>
				s.page.evaluate(() => {
					const element = document.activeElement as HTMLElement | null;
					const area = document.querySelector('section#messages textarea');
					const form = area?.closest('form') ?? area?.parentElement;
					const box = element?.getBoundingClientRect();
					return {
						name: (element?.getAttribute('aria-label') ?? element?.textContent ?? '').replaceAll(/\s+/g, ' ').trim().slice(0, 50),
						tag: element?.tagName.toLowerCase() ?? '',
						top: box ? Math.round(box.top) : null,
						bottom: box ? Math.round(box.bottom) : null,
						rowTop: form ? Math.round(form.getBoundingClientRect().top) : null,
						isInRow: Boolean(form && element && form.contains(element)),
						isInThread: Boolean(element?.closest('section#messages'))
					};
				});
			const steps: Awaited<ReturnType<typeof readFocus>>[] = [];
			if (hasFirst) {
				steps.push(await readFocus());
				for (let index = 0; index < 60; index++) {
					await s.page.keyboard.press('Tab');
					await s.page.waitForTimeout(60);
					const step = await readFocus();
					steps.push(step);
					if (/send/i.test(step.name) || !(await s.page.evaluate(() => Boolean(document.activeElement?.closest('section#messages'))))) break;
				}
				const forward = steps.length;
				for (let index = 0; index < forward; index++) {
					await s.page.keyboard.press('Shift+Tab');
					await s.page.waitForTimeout(60);
					steps.push(await readFocus());
				}
			}
			const hidden = steps.filter((step) => step.isInThread && !step.isInRow && step.bottom !== null && step.rowTop !== null && step.bottom > step.rowTop);
			put('13-4g', `Tab to Send and back, reply row docked (renata ${width}x${height}, Millie Boyd)`, { stops: steps.length, hiddenUnderTheRow: hidden, isPass: steps.length > 0 && hidden.length === 0, steps });
		});
	}
}

// 14. T4: the one act that saves. Priya sends a reply for real, so it runs last and no other reading sees its effect.
async function s14(browser: Browser, reaches: Map<ReaderName, Reach>) {
	await withSession(browser, reaches, 'priya', 375, 740, async (s) => {
		s.isPassing = true;
		await arrive(s, camille);
		const readLine = () =>
			s.page.getByRole('main').getByRole('link', { name: 'Message the Client' }).evaluate((link) => ({
				accessibleName: link.getAttribute('aria-label') ?? (link as HTMLElement).innerText.replaceAll(/\s+/g, ' ').trim(),
				mark: link.closest('li')?.dataset.tone ?? null
			}));
		const readPane = () => linesOf(section(s.page, 'messages').innerText(), 5);
		const before = await readLine();
		await line(s, 'messages');
		const paneBefore = await readPane();
		const reply = section(s.page, 'messages').locator('textarea').first();
		await reply.fill(`T4 evidence reply ${new Date().toISOString()}`);
		const sending = s.page.waitForResponse((response) => response.request().method() === 'POST' && /\/messages$/.test(new URL(response.url()).pathname), { timeout: 10_000 });
		await section(s.page, 'messages').getByRole('button', { name: /^Send/ }).first().click();
		const response = await sending;
		await settle(s.page, 800);
		const after = await readLine();
		const paneAfter = await readPane();
		put('14-T4', 'Priya on Millie Boyd at 375x740: the Messages line and the pane before and after sending a reply, no reload', {
			status: response.status(),
			before,
			after,
			paneBefore,
			paneAfter,
			sent: s.caught
		});
	});
}

// ---- the report: acts.md, written from the same readings as acts.json ----
const SECTION_TITLES: Record<string, string> = {
	'1-3b+5a+7f': '1. 3b: every form, open / Cancel / Escape (and Lena on Morgan Grier: "Ask an Owner or Admin to void this Contract")',
	'1-3b-375': '1b. 3b at 375x740 as Priya',
	'3-8f': '3. 8f: Contract pane, Void this Contract',
	'5-T3T4T5': '5. T3 / T4 / T5 reach (no save)',
	'6-9b': '6. 9b: refused saves (400 with a field error, then 403), values the page accepts',
	'7-9c': '7. 9c: the real next page refused before the press (HTTP 500, and aborted)',
	'8-3a': '8. 3a Back from the Clients list (Apply pressed), On call and Contracts runs, 3c Birth Plan page, 3e aria-current',
	'9-T6': '9. T6: Activity',
	'10-5b': '10. 5b: the header strip acts drawn for Priya, and the BFF\'s answer to each act\'s own request (a dry probe that cannot save)',
	'11-offline': '11. Offline writes (ADR-0059): Priya, no signal, a Visit note and a Message',
	'12-T7': "12. T7, Lena's acts on Morgan Grier: what is drawn, and the BFF's answer to each act (a probe that passes the gate and fails validation, or is refused; nothing is written)",
	'13-4g': '13. 4g / T9: Tab through the thread to Send and back with the reply row docked',
	'14-T4': '14. T4: Priya sends a reply, the Messages line and the pane before and after (THIS ONE ACT SAVES: it posts a real Message to the BFF, so it runs last and no other reading sees it)'
};

function describeLine(key: string, value: Record<string, unknown> | undefined) {
	if (!value) return `- ${key}: not gathered`;
	const focus = value.focusAfterOpen as { tag?: string; name?: string } | undefined;
	const form = value.form as { kind?: string } | undefined;
	const sent = (value.sentOnOpen as { method: string; path: string }[] | undefined) ?? [];
	return `- ${key} (${String(value.reader)}, ${String(value.width)}): opener "${String(value.opener)}"; presses ${String(value.presses)}; focus after open ${focus?.tag ?? '?'} "${focus?.name ?? ''}"; kind ${form?.kind ?? '?'}; requests sent on the press: ${sent.length > 0 ? sent.map((entry) => `${entry.method} ${entry.path}`).join('; ') : 'none'}`;
}

function nineB(value: Record<string, unknown>) {
	const rows: string[] = [];
	for (const status of [400, 403]) {
		const r = value[`refused ${status}`] as Record<string, unknown> | undefined;
		if (!r) continue;
		const focus = r.focus as { tag?: string; name?: string } | undefined;
		const summary = r.summary as { heading?: string; lines?: string[]; hasFocus?: boolean } | null | undefined;
		const invalid = (r.invalid as { field: string }[] | undefined) ?? [];
		rows.push(`  - ${status}: request reached the script ${String(r.requestReachedTheScript)}; focus ${focus?.tag ?? '?'} "${focus?.name ?? ''}"; typed kept ${String(r.typedKept)}${((r.typedLost as unknown[] | undefined)?.length ?? 0) > 0 ? ` (lost ${JSON.stringify(r.typedLost)})` : ''}; summary ${summary ? `"${summary.heading ?? ''}" lines ${JSON.stringify(summary.lines)} focus inside ${String(summary.hasFocus)}` : 'none'}; fields carrying a message ${invalid.length > 0 ? invalid.map((entry) => entry.field).join(', ') : 'none'}`);
	}
	return rows.join('\n');
}

function extrasFor(key: string, section_: Record<string, unknown>, sec1: Record<string, Record<string, unknown>>, fiveA: string[], sevenF: string[]) {
	let md = '';
	switch (key) {
	case '6-9b': {
		md += 'The 400 body is `{code: "INVALID_ARGUMENT", message: "Check what you entered.", details: {<the form\'s first field>: "Enter a different <field> (the evidence script refuses this one)."}}`; the 403 is `{code: "FORBIDDEN", message: "You do not have permission to do this."}`. The values typed pass the page\'s own checks (`browserChecksBeforeSubmit` is what the browser still held invalid before the press; empty means none). Each `caught[]` entry shows what was posted and the exact answer.\n\n';
		for (const [name, value] of Object.entries(section_)) md += `- **${name}**\n${nineB(value as Record<string, unknown>) || '  - nothing recorded'}\n`;
		md += '\n';
	
	break;
	}
	case '7-9c': {
		md += 'The script arms a refusal on the next read of a later page (a GET with a `cursor=` parameter, or the POST to `/visits/list`) before each press, holds it 700ms, then refuses it; it presses again until a next-page request is asked for. `nextPageGetSent: false` means no next-page request went out in six presses.\n\n';
		for (const [name, value] of Object.entries(section_)) {
			const r = value as Record<string, unknown>;
			md += `- **${name}**: next-page GET sent ${String(r.nextPageGetSent)} (presses ${JSON.stringify(r.pressesUntilTheNextPageWasAsked)}); rows ${String(r.rowsBefore)} -> ${String(r.rowsAfter)}; while held ${JSON.stringify(r.whileHeld)}; words added ${JSON.stringify(r.wordsAdded)}; alerts ${JSON.stringify(r.alertsInSection)}; "Try again" buttons ${String(r.tryAgainButtons)}\n`;
		}
		md += '\n';
	
	break;
	}
	case '12-T7': {
		md += 'Pass: every act drawn answers 400 (or 409, for a repeated start) and every act not drawn answers 403 or 404.\n\n| Act | Drawn | Probe | Body | Status | Message | Details | Pass |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n';
		for (const value of Object.values(section_)) {
			const row = value as Record<string, unknown>;
			if (Array.isArray(row) || typeof row.act !== 'string') continue;
			md += `| ${String(row.act)} | ${row.isDrawn === undefined ? '?' : (row.isDrawn ? 'yes' : 'no')} | ${String(row.probe)} | \`${textOf(row.body)}\` | ${textOf(row.status)} | ${textOf(row.message)} | \`${textOf(row.details)}\` | ${textOf(row.isPass)} |\n`;
		}
		md += '\n';
		break;
	}
	case '1-3b+5a+7f': {
		md += '### Summaries\n\n**5a: what appears before anything is sent**\n\n' + fiveA.map((name) => describeLine(name, sec1[name])).join('\n') + '\n\n**7f: presses to the focused first field (1280x800)**\n\n' + sevenF.map((name) => describeLine(name, sec1[name])).join('\n') + '\n\nFull dialog text, buttons and their computed backgrounds are below under the same keys (`form.text`, `form.buttons[].bg`).\n\n';
	
	break;
	}
	// No default
	}
	return md;
}

function renderMarkdown(head: string, seconds: number) {
	const sec1 = (results['1-3b+5a+7f'] ?? {}) as Record<string, Record<string, unknown>>;
	let md = `# Acts evidence, Engagement record\n\nHEAD \`${head}\`. Script: \`app/scripts/climb-evidence/acts.ts\`, run against ${baseUrl} on ${new Date().toISOString()} in ${seconds}s. Every non-GET to /api/ was fulfilled or aborted by the script (default 403 \`{code: FORBIDDEN}\`); nothing saved reached the BFF (the one POST let through is the Clients list's own read, \`POST .../clients/list\`, which carries the typed name in its body and saves nothing). The only other requests the script itself sends to the BFF are section 10's and section 12's dry probes, each with a body no field accepts (section 12 sends an Idempotency-Key on each). Raw readings: \`acts${only ? `-${only.replaceAll(',', '-')}` : ''}.json\` beside this file. Shots: \`shots/\`.\n\nConventions: "presses" counts from arriving on the record; opening a folded panel is a press, and so is going back to the panels from another section. Focus is \`document.activeElement\` (tag and computed name). "pageUnchangedAfterCancel" compares \`main\`'s innerText before opening and after Cancel. Role and width are on every reading.\n\n`;
	const fiveA = ['End care', 'Remove (inside the Doulas dialog)', 'Void this Contract (Camille)', 'Void this Contract (Imani, open request)', 'Offer Withdraw (Tamsin)', 'Remove payment (Morgan Grier)', 'gap Clear', 'Invoice Void (Imani, Dee)', 'Invoice Write off (Imani, Dee)', 'Invoice Void (Camille INV-0036, Dee)', 'Invoice Write off (Camille INV-0036, Dee)'];
	const sevenF = ['Add time away', 'Birth outcome first answer (Priya, 7f)', 'Change the Draft Contract (Odalys)', 'Care Plan Add', 'Offer this work (Tamsin)', 'Record fee payment (Reese)', 'Billing question Change (Imani, Dee)', 'Billing question Change (Camille, Dee)'];
	for (const [key, title] of Object.entries(SECTION_TITLES)) {
		const section_ = results[key] as Record<string, unknown> | undefined;
		md += `## ${title}\n\n`;
		if (!section_) {
			md += '(not gathered in this run; see Not gathered)\n\n';
			continue;
		}
		md += extrasFor(key, section_, sec1, fiveA, sevenF);
		for (const [name, value] of Object.entries(section_)) md += `### ${name}\n\n\`\`\`json\n${JSON.stringify(value, undefined, 1).slice(0, 14_000)}\n\`\`\`\n\n`;
	}
	md += `## Not gathered\n\n${notGathered.length > 0 ? notGathered.map((note) => `- ${note}`).join('\n') : '- (nothing failed in the script)'}\n`;
	return md;
}

const browser = await chromium.launch();
const started = Date.now();
try {
	const reaches = new Map<ReaderName, Reach>();
	for (const reader of Object.keys(READERS) as ReaderName[]) {
		try {
			reaches.set(reader, await reachOf(READERS[reader]));
		} catch (error) {
			notGathered.push(`${reader}: sign-in failed: ${String(error).slice(0, 120)}`);
		}
	}
	if (only === 'explore') await explore(browser, reaches);
	else {
		const parts: Record<string, (b: Browser, r: Map<ReaderName, Reach>) => Promise<unknown>> = { s1, s3, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14 };
		for (const [name, run] of Object.entries(parts)) {
			if (only && !only.split(',').includes(name)) continue;
			try {
				await run(browser, reaches);
			} catch (error) {
				notGathered.push(`${name} stopped: ${String(error).slice(0, 160)}`);
			}
		}
	}
} finally {
	await browser.close();
	const head = process.env.HEAD_SHA ?? Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: import.meta.dir }).stdout.toString().trim();
	const seconds = Math.round((Date.now() - started) / 1000);
	const stem = `${outputDirectory}/acts${only ? `-${only.replaceAll(',', '-')}` : ''}`;
	await Bun.write(`${stem}.json`, JSON.stringify({ head, seconds, notGathered, results }, undefined, '\t'));
	await Bun.write(`${stem}.md`, renderMarkdown(head, seconds));
}
