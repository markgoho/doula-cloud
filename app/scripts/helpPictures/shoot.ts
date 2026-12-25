// Takes one picture: opens the screen, waits until it is still, and reads off it what the page beside the picture needs.
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import type { PictureFacts, ReaderKey } from '../../../site/src/lib/help/section';
import { READER_SIGN_INS, type Marker, type Shot, type ShotList, type SignIn, type Step, type Target } from '../../../site/src/lib/help/shots';
import { PREVIEW_SERVER_ORIGIN } from '../../e2e/ports';
import { stubTotpFactor } from '../../e2e/totpStub';
import { NAMES_CLIENT_AFTER_A_LOSS } from '../../src/copy/neverPublic';
import { defined } from '../../src/testing/defined';
import { forbiddenLines } from './forbidden';
import { SHOOT_AT, type Session, type Stack } from './seed';

const SCREEN_WIDTH = 1280;
const PART_WIDTH = 480;
const PHONE_WIDTH = 375;
const FIRST_SCREENFUL = 800;
// The browser draws nothing past 16,384 device pixels, and a picture has two for each CSS pixel.
const TALLEST = 8000;
const CROP_PADDING = 16;
// A marker sits level with the first line of what it points at, or the middle of something shorter.
const MARKER_DROP = 20;
// A button has room at its edge for a marker. Words that start at the edge don't, so theirs sits beside them.
const MARKER_BESIDE_WORDS = 20;
const STEP_LIMIT_MS = 10_000;
const STILL_LIMIT_MS = 30_000;

/**
One picture to take: a shot for one reader.
*/
export interface Picture {
	page: string;
	name: string;
	reader: ReaderKey;
	shot: Shot;
}

export interface TakenPicture {
	webp: Uint8Array;
	facts: PictureFacts;
	forbidden: string[];
}

export function picturesOf({ page, shots }: ShotList): Picture[] {
	return shots.flatMap((shot): Picture[] =>
		shot.eachReader === undefined
			? [{ page, name: shot.name, reader: shot.reader, shot }]
			: shot.eachReader.map((reader) => ({ page, name: `${shot.name}-${reader}`, reader, shot }))
	);
}

export function signInOf({ shot, reader }: Picture): SignIn | 'nobody' {
	return shot.signIn ?? READER_SIGN_INS[reader];
}

interface Window {
	width: number;
	height: number;
	isPhone?: boolean;
}

/**
A browser window in the light theme, at the instant of the pictures, signed in when there is a session.
*/
export async function openWindow(browser: Browser, { width, height, isPhone = false }: Window, session: Session | undefined): Promise<BrowserContext> {
	const context = await browser.newContext({
		viewport: { width, height },
		deviceScaleFactor: 2,
		isMobile: isPhone,
		hasTouch: isPhone,
		colorScheme: 'light',
		reducedMotion: 'reduce',
		timezoneId: 'America/New_York',
		locale: 'en-US',
		serviceWorkers: 'block'
	});
	context.setDefaultTimeout(STEP_LIMIT_MS);
	await context.clock.setFixedTime(SHOOT_AT);
	if (session) {
		await context.addCookies([
			{ name: '__session', value: session.cookie, url: PREVIEW_SERVER_ORIGIN, httpOnly: true, secure: false, sameSite: 'Lax' }
		]);
	}
	return context;
}

/**
Waits until the network, the fonts and the pictures are in and the page has stopped changing.
*/
export async function settle(page: Page): Promise<void> {
	await page.waitForLoadState('networkidle', { timeout: STILL_LIMIT_MS });
	let before = '';
	let stillFor = 0;
	const giveUpAt = performance.now() + STILL_LIMIT_MS;
	while (stillFor < 3) {
		if (performance.now() > giveUpAt) throw new Error('the screen never came to rest');
		await page.waitForTimeout(150);
		const now = await page.evaluate(async () => {
			await document.fonts.ready;
			// A closed drawer can hold a skeleton for good, so only a visible one counts.
			const isBusy = [...document.querySelectorAll('[aria-busy="true"]')].some((each) => each.checkVisibility());
			const isDrawing = [...document.images].some((image) => image.checkVisibility() && !image.complete && image.loading !== 'lazy');
			return isBusy || isDrawing || !document.querySelector('main') ? '' : `${innerHeight}${document.body.getHTML()}`;
		});
		stillFor = now !== '' && now === before ? stillFor + 1 : 0;
		before = now;
	}
}

// How far the thing that scrolls most still has to go: the page, or a pane inside it.
function hiddenBelow(page: Page): Promise<number> {
	return page.evaluate(() => {
		const panes = [...document.querySelectorAll('body *')].filter(
			(element) => element.checkVisibility() && element.tagName !== 'TEXTAREA' && /auto|scroll/.test(getComputedStyle(element).overflowY)
		);
		return Math.max(document.documentElement.scrollHeight - innerHeight, ...panes.map((pane) => pane.scrollHeight - pane.clientHeight));
	});
}

// The app scrolls inside its panes, so a taller window is the only way to see all of one.
async function growToFit(page: Page, width: number): Promise<void> {
	let height = page.viewportSize()?.height ?? FIRST_SCREENFUL;
	let last = Infinity;
	for (;;) {
		const hidden = await hiddenBelow(page);
		// A pane with a height of its own doesn't grow with the window.
		if (hidden <= 0 || hidden >= last) return;
		last = hidden;
		height += hidden;
		if (height > TALLEST) throw new Error(`the screen is ${height} tall, and a picture can be ${TALLEST}. Set the shot's height.`);
		await page.setViewportSize({ width, height });
		await settle(page);
	}
}

function find(from: Page | Locator, target: Target): Locator {
	const inside = target.within ? find(from, target.within) : from;
	const isExact = target.isPartial !== true;
	let found: Locator;
	if ('role' in target) found = inside.getByRole(target.role as Parameters<Page['getByRole']>[0], { ...(target.name !== undefined && { name: target.name, exact: isExact }) });
	else if ('label' in target) found = inside.getByLabel(target.label, { exact: isExact });
	else if ('text' in target) found = inside.getByText(target.text, { exact: isExact });
	else found = inside.locator(target.css);
	const visible = found.filter({ visible: true });
	return target.nth === undefined ? visible : visible.nth(target.nth);
}

async function only(page: Page, target: Target, what: string): Promise<Locator> {
	const found = find(page, target);
	// Nothing in time is a count of none, below.
	await Promise.allSettled([found.first().waitFor()]);
	const count = await found.count();
	if (count !== 1) throw new Error(`${what}: ${count} things match ${JSON.stringify(target)}, and it takes exactly one`);
	return found;
}

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

async function boxOf(page: Page, target: Target, what: string): Promise<Box> {
	const found = await only(page, target, what);
	const box = await found.boundingBox();
	if (!box) throw new Error(`${what}: it has no place on the screen`);
	return box;
}

async function take(page: Page, step: Step, typed: { email: string; password: string } | undefined): Promise<void> {
	if ('key' in step) {
		await page.keyboard.press(step.key);
	} else if ('press' in step) {
		const pressed = await only(page, step.press, 'a step');
		await pressed.click();
	} else if ('fill' in step) {
		const field = await only(page, step.fill, 'a step');
		await field.fill(step.with.replace(/^\{(email|password)\}$/, (_, key: 'email' | 'password') => defined(typed, 'typedBy, for a step that types a sign-in')[key]));
	} else {
		const field = await only(page, step.from, 'a step');
		await field.selectOption(step.choose);
	}
	await settle(page);
}

// A step can leave a ring around a field, and a window as tall as the screen before it.
async function comeToRest(page: Page, shot: Shot, width: number): Promise<void> {
	await page.evaluate(() => {
		const held = document.activeElement;
		if (held instanceof HTMLElement && held.matches('input, textarea, select')) held.blur();
	});
	if (shot.height !== undefined) return;
	await page.setViewportSize({ width, height: FIRST_SCREENFUL });
	await settle(page);
	await growToFit(page, width);
}

// The part of the window in the picture, on whole pixels.
async function frameOf(page: Page, { crop }: Shot): Promise<Box> {
	const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
	if (!crop) return { x: 0, y: 0, width, height };
	const targets: readonly Target[] = Array.isArray(crop.to) ? crop.to : [crop.to as Target];
	const boxes = await Promise.all(targets.map((target) => boxOf(page, target, 'the crop')));
	const padding = crop.padding ?? CROP_PADDING;
	const first = { left: Math.min(...boxes.map((box) => box.x)), top: Math.min(...boxes.map((box) => box.y)) };
	const last = { right: Math.max(...boxes.map((box) => box.x + box.width)), bottom: Math.max(...boxes.map((box) => box.y + box.height)) };
	const left = Math.max(0, Math.floor(first.left - padding));
	const top = Math.max(0, Math.floor(first.top - padding));
	const right = Math.min(width, Math.ceil(last.right + padding));
	const bottom = Math.min(height, Math.ceil(last.bottom + padding), top + (crop.height ?? Infinity));
	if (right <= left || bottom <= top) throw new Error('the crop is outside the window. Set a taller height, or none.');
	return { x: left, y: top, width: right - left, height: bottom - top };
}

const percent = (part: number, whole: number) => Math.round((part / whole) * 10_000) / 100;

async function placeOf(page: Page, frame: Box, { part, at, nudge }: Marker): Promise<PictureFacts['markers'][number]> {
	const box = await boxOf(page, at, `the marker ${part}`);
	const isWords = 'text' in at || ('role' in at && at.role === 'heading');
	const x = percent(box.x - (isWords ? MARKER_BESIDE_WORDS : 0) + (nudge?.x ?? 0) - frame.x, frame.width);
	const y = percent(box.y + Math.min(box.height / 2, MARKER_DROP) + (nudge?.y ?? 0) - frame.y, frame.height);
	if (x < 0 || x > 100 || y < 0 || y > 100) throw new Error(`the marker ${part} points outside the picture, at ${x}%, ${y}%`);
	return { key: part, x, y };
}

// All a person could read on the screen, what is typed in a field included.
function wordsOn(page: Page): Promise<string> {
	return page.evaluate(() => {
		const fields = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].filter((field) => field.checkVisibility());
		// eslint-disable-next-line unicorn/prefer-dom-node-text-content -- innerText leaves out what is hidden, and textContent doesn't
		return [document.title, document.body.innerText, ...fields.flatMap((field) => [field.value, field.placeholder])].join('\n');
	});
}

// The one check that is of the picture and not the whole screen: a long list holds this Client further down.
async function clientAfterALossIn(page: Page, frame: Box): Promise<string[]> {
	const named = await page.getByText(NAMES_CLIENT_AFTER_A_LOSS).filter({ visible: true }).all();
	const boxes = await Promise.all(named.map((each) => each.boundingBox()));
	const isShown = boxes.some(
		(box) => box !== null && box.x < frame.x + frame.width && box.x + box.width > frame.x && box.y < frame.y + frame.height && box.y + box.height > frame.y
	);
	return isShown ? ['a Client after a loss, whom no picture shows'] : [];
}

async function addressOf(stack: Stack, session: Session | undefined, { path, client, invitedBy }: Shot): Promise<string> {
	let filled = invitedBy === undefined ? path : path.replaceAll('{invitation}', () => stack.inviteTokenOf(invitedBy));
	if (client !== undefined) {
		if (!session) throw new Error('a screen of a Client needs someone signed in');
		const ids = await stack.clientIds(session, client);
		if (path.includes('{engagement}') && ids.engagement === undefined) throw new Error(`${client} has no work to open`);
		filled = filled.replaceAll('{client}', () => ids.client).replaceAll('{engagement}', () => ids.engagement ?? '');
	}
	if (filled.includes('{')) throw new Error(`the path ${path} needs a client or an invitation`);
	if (filled.startsWith('/')) return `${PREVIEW_SERVER_ORIGIN}${filled}`;
	if (!session) throw new Error(`the path ${path} is under a Practice, which needs someone signed in`);
	return `${PREVIEW_SERVER_ORIGIN}/practices/${session.practiceId}${filled === '' ? '' : `/${filled}`}`;
}

function widthOf(shot: Shot): number {
	if (shot.isPhone) return PHONE_WIDTH;
	return shot.width ?? (shot.crop ? PART_WIDTH : SCREEN_WIDTH);
}

export async function takePicture(browser: Browser, stack: Stack, picture: Picture): Promise<TakenPicture> {
	const { shot, reader } = picture;
	const who = signInOf(picture);
	const session = who === 'nobody' ? undefined : await stack.sessionFor(who);
	const width = widthOf(shot);
	const context = await openWindow(browser, { width, height: shot.height ?? FIRST_SCREENFUL, isPhone: shot.isPhone === true }, session);
	try {
		const page = await context.newPage();
		// The Auth emulator has no authenticator app, so the browser is told it has one.
		await stubTotpFactor(page, stack.request);
		await stack.holdClock();
		await page.goto(await addressOf(stack, session, shot));
		await settle(page);
		if (shot.height === undefined) await growToFit(page, width);
		const steps = shot.steps ?? [];
		const typed = shot.typedBy && stack.credentialsOf(shot.typedBy);
		for (const step of steps) await take(page, step, typed);
		if (steps.length > 0) await comeToRest(page, shot, width);
		const frame = await frameOf(page, shot);
		const markers: PictureFacts['markers'][number][] = [];
		const marked = (shot.markers ?? []).filter(({ readers }) => readers === undefined || readers.includes(reader));
		for (const marker of marked) markers.push(await placeOf(page, frame, marker));
		const png = await page.screenshot({ clip: frame, animations: 'disabled', caret: 'hide' });
		return {
			webp: await new Bun.Image(png).webp({ lossless: true }).bytes(),
			facts: { width: frame.width, height: frame.height, markers },
			forbidden: [...forbiddenLines(await wordsOn(page)), ...(await clientAfterALossIn(page, frame))]
		};
	} finally {
		await context.close();
	}
}
