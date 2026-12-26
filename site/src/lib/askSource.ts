import type { AskCopy, PressQuestion, SavedAnswer } from '#lib/askCopy.js';
import { formatPageTitle } from '#lib/product.js';
import { STATE_NAMES } from '#lib/states.js';

/**
 * What the Q&A knows, in the one file the BFF reads (#4573, ADR-0085):
 * /ask-source.json. `api/internal/question/source.go` holds the same shape.
 */
export interface SourcePage {
	path: string;
	title: string;
	text: string;
}

export interface Place {
	name: string;
	pages: SourcePage[];
}

export interface AskSource {
	version: string;
	facts: string;
	pages: SourcePage[];
	places: Record<string, Place>;
	lines: Record<string, string>;
	questions: PressQuestion[];
	saved: SavedAnswer[];
}

// Every question carries this much, so past it the build fails.
export const MAX_SHARED = 150_000;
// Help says how to use the app, and the Q&A is for deciding whether to (#4652).
const HELP = /^\/help(\/|$)/;
// Every word of it is on /resources too.
const REPEATED = '/guides';
// Bills are added with nobody watching, so a place past this is cut.
export const MAX_PLACE = 60_000;

// Bun's own HTML parser, which the build and the specs run under. Named here
// because Bun's types, taken whole, replace the browser's for all of site/.
interface Rewriter {
	on(selector: string, handlers: { element?: (element: { remove(): void }) => void; text?: (chunk: { text: string }) => void }): this;
	transform(html: string): string;
}
declare const HTMLRewriter: new () => Rewriter;

const LEGISLATION = '/doula-legislation/';
const PLACE_PAGE = /^\/(?:doula-legislation|doula-reimbursement|tools\/medicaid-doula-fees)\/(?<place>[a-z-]+)$/;
const BLOCKS = 'address, blockquote, caption, dd, details, div, dl, dt, figcaption, h1, h2, h3, h4, li, ol, p, section, summary, table, tr, ul, br';
// [data-read-next] holds cards that repeat the titles and descriptions of pages sent whole.
const UNREAD = 'script, style, svg, nav, form, button, input, select, textarea, label, output, noscript, [data-ways-in], [data-read-next], [aria-hidden="true"]';
const TITLE_END = formatPageTitle('');
// Before each bill, and nowhere a page could have it itself.
const BILL = '\u{1}';

// The entities Svelte writes, and the few a page's source spells out.
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': '\'' };

function decoded(text: string): string {
	return text.replaceAll(/&([a-z]+|#39);/g, (whole, name: string) => ENTITIES[name] ?? whole);
}

// One built page as a reader sees it: its title, and the words in its main.
export function readPage(path: string, html: string): SourcePage {
	let title = '';
	let text = '';
	// In a pass of its own: a removed element's words still reach a handler
	// in the pass that removes it.
	const seen = new HTMLRewriter().on(UNREAD, { element: (element) => void element.remove() }).transform(html);
	new HTMLRewriter()
		.on('title', { text: (chunk) => void (title += chunk.text) })
		.on('main', { text: (chunk) => void (text += chunk.text.replaceAll(/\s+/g, ' ')) })
		.on('main td, main th', { element: () => void (text += ' ') })
		.on(BLOCKS.split(', ').map((tag) => `main ${tag}`).join(', '), { element: () => void (text += '\n') })
		.on('main li.bill', { element: () => void (text += path.startsWith(LEGISLATION) ? BILL : '') })
		.transform(seen);
	const lines = decoded(text).split('\n').map((line) => line.replaceAll(/ +/g, ' ').trim()).filter((line) => line !== '');
	return { path, title: decoded(title).trim().replace(TITLE_END, ''), text: lines.join('\n') };
}

function placeName(slug: string): string {
	if (slug === 'federal') return 'Congress';
	const name = Object.values(STATE_NAMES).find((state) => state.toLowerCase().replaceAll(' ', '-') === slug);
	if (name === undefined) throw new Error(`${slug} is not a place the Q&A knows the name of.`);
	return name;
}

// The text up to the last whole bill that fits, and how many were left out.
function cutAtBill(text: string, room: number): { text: string; left: number } {
	const bills = text.split(BILL);
	let kept = String(bills.shift());
	let count = 0;
	for (const bill of bills) {
		if (kept.length + bill.length > room) break;
		kept += bill;
		count += 1;
	}
	return { text: kept.trim(), left: bills.length - count };
}

function buildPlaces(pages: SourcePage[], warn: (message: string) => void): Record<string, Place> {
	const places: Record<string, Place> = {};
	// The legislation page is a place's first, because it is the guide a
	// question about the law is pointed to.
	const ordered = pages.toSorted((a, b) => a.path.localeCompare(b.path));
	for (const page of ordered) {
		const slug = String(PLACE_PAGE.exec(page.path)?.groups?.['place']);
		places[slug] ??= { name: placeName(slug), pages: [] };
		places[slug].pages.push(page);
	}
	for (const place of Object.values(places)) {
		const others = place.pages.filter((page) => !page.path.startsWith(LEGISLATION));
		const room = MAX_PLACE - others.reduce((total, page) => total + page.text.length, 0);
		place.pages = place.pages.map((page) => {
			if (!page.path.startsWith(LEGISLATION)) return page;
			const { text, left } = cutAtBill(page.text, room);
			if (left > 0) warn(`${page.path}: the Q&A gets this page without its last ${left} bills, to stay under ${MAX_PLACE} characters.`);
			return { ...page, text };
		});
	}
	return places;
}

export interface SiteBuild {
	// The built HTML by path, such as /pricing.
	pages: Map<string, string>;
	// The paths the sitemap lists. A page outside it is not content.
	listed: Set<string>;
	facts: string;
	copy: AskCopy;
	warn: (message: string) => void;
	digest: (text: string) => string;
}

// The file's whole content. It throws on anything that would leave the Q&A with less than it needs.
export function buildAskSource({ pages, listed, facts, copy, warn, digest }: SiteBuild): AskSource {
	const shared: SourcePage[] = [];
	const local: SourcePage[] = [];
	const paths = pages.keys().toArray().toSorted((a, b) => a.localeCompare(b));
	for (const path of paths) {
		const isLocal = PLACE_PAGE.test(path);
		const isShared = listed.has(path) && path !== '/ask' && path !== REPEATED && !path.startsWith('/p/') && !HELP.test(path) && !path.startsWith(LEGISLATION);
		if (!isLocal && !isShared) continue;
		const page = readPage(path, String(pages.get(path)));
		if (page.title === '' || page.text === '') throw new Error(`${path} has no title or no words for the Q&A to read.`);
		(isLocal ? local : shared).push(page);
	}
	const missing = copy.questions.find((question) => question.page !== '/ask' && shared.every((page) => page.path !== question.page));
	if (missing !== undefined) throw new Error(`The question "${missing.name}" stands on ${missing.page}, which is not a page.`);

	const unsaved = copy.questions.find(({ question }) => copy.saved.every((saved) => saved.question !== question));
	if (unsaved !== undefined) throw new Error(`The question "${unsaved.name}" has no saved answer.`);
	for (const { name, pages: named } of copy.saved) {
		if (named.length === 0 || named.some(({ path, title }) => shared.every((page) => page.path !== path || page.title !== title))) {
			throw new Error(`The saved answer "${name}" names no page, or one that is gone or has another title.`);
		}
	}

	const content = {
		facts: facts.replaceAll(/\s*<!--[\s\S]*?-->/g, '').trim(),
		pages: shared,
		places: buildPlaces(local, warn),
		lines: copy.lines,
		questions: copy.questions,
		saved: copy.saved
	};
	const size = content.facts.length + shared.reduce((total, page) => total + page.path.length + page.title.length + page.text.length, 0);
	if (size > MAX_SHARED) {
		throw new Error(`Every question to the Q&A would carry ${size} characters, over ${MAX_SHARED} (ADR-0085). Shorten a page, or decide what the Q&A leaves out.`);
	}
	return { version: digest(JSON.stringify(content)).slice(0, 12), ...content };
}
