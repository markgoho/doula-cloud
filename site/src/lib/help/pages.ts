import type { HelpSection, HelpSectionPage, HelpSharedPage, Note, Part, Picture } from './section.js';
import {
	factsOf,
	hasInMenu,
	HELP_PATH,
	helpPath,
	isShared,
	pageNamed,
	pagesFor,
	partsFor,
	picturePath,
	picturesFor,
	sectionNamed,
	sectionOf,
	splitTarget,
	type HelpSource
} from './source.js';
import { isFor, lineFor, linesFor, plainText, runsOf } from './words.js';

/**
 * Help's pages, made from its source: one view for each address, with every
 * link already worked out for the reader it is for.
 */

export interface RunView {
	text: string;
	isLabel?: true;
	href?: string;
}

export interface LinkView {
	name: string;
	href: string;
	isCurrent?: boolean;
	isUnder?: boolean;
}

// In a list, with its one line.
export interface ListedView extends LinkView {
	purpose: RunView[];
}

export interface ChoiceView extends LinkView {
	hint: string;
}

export interface PictureView {
	src: string;
	alt: string;
	width: number;
	height: number;
}

export interface MarkerView {
	number: number;
	href: string;
	name: string;
	x: number;
	y: number;
}

export interface NoteView {
	question: RunView[];
	answer: RunView[];
}

export interface PartView {
	key: string;
	number?: number;
	heading: string;
	words: RunView[][];
	steps: RunView[][];
	pages: ListedView[];
	pictures: PictureView[];
	notes: NoteView[];
}

export interface PartGroup {
	heading?: string;
	parts: PartView[];
}

export type HelpBody =
	| { kind: 'choice'; choices: ChoiceView[]; others: ListedView[] }
	| { kind: 'list'; pages: ListedView[] }
	| { kind: 'section'; screen?: PictureView; markers: MarkerView[]; groups: PartGroup[]; foot?: NoteView; related: LinkView[] }
	| { kind: 'notInMenu'; words: RunView[][] };

export interface HelpPage {
	path: string;
	heading: string;
	// The heading and, on a reader's version, whose it is.
	title: string;
	description: string;
	isIndexed: boolean;
	canonicalPath: string;
	// Pages between /help and this one, for its breadcrumb data.
	parents: { name: string; path: string }[];
	purpose: RunView[];
	// The page this one is under, for a page the menu folds away.
	parent?: LinkView;
	// Empty where the page is the same for everyone.
	tabs: ChoiceView[];
	menu: LinkView[];
	// The pages either side of this one in that menu.
	previous?: LinkView;
	next?: LinkView;
	body: HelpBody;
}

// The version search engines are given: the only one with every section.
export const CANONICAL_READER = 'run-a-team';

const HELP = { name: 'Help', path: HELP_PATH };
const QUESTION_PURPOSE = 'What each part of DoulaCloud is for and how to use it, for the way you work.';

function hrefTo(source: HelpSource, target: string, reader: string | undefined): string {
	if (target.startsWith('/')) return target;
	const { page, part } = splitTarget(target);
	const path = isShared(source, page) ? helpPath(page) : helpPath(reader, page);
	return part === undefined ? path : `${path}#${part}`;
}

function viewOf(source: HelpSource, text: string, reader: string | undefined): RunView[] {
	return runsOf(text).map(({ to, ...run }) => (to === undefined ? run : { ...run, href: hrefTo(source, to, reader) }));
}

function purposeOf(source: HelpSource, page: string, reader: string | undefined): string {
	return lineFor(sectionOf(source, page)?.purpose, reader);
}

function linkTo(source: HelpSource, page: string, reader: string | undefined): LinkView {
	return { name: String(pageNamed(source, page)?.name), href: hrefTo(source, page, reader) };
}

function choices(source: HelpSource, page: string | undefined, current?: string): ChoiceView[] {
	return source.readers.map(({ key, name, hint }) => ({
		name,
		hint,
		href: helpPath(key, page),
		isCurrent: key === current
	}));
}

// `current` is the page that is open, which unfolds the pages under its own section.
function menuKeys(source: HelpSource, reader: string, current?: string): string[] {
	const isListed = (key: string) => {
		const page = sectionNamed(source, key);
		return page?.isFolded !== true || page.under === current || page.under === sectionNamed(source, current)?.under;
	};
	return [...(source.menus[reader] ?? []).filter((key) => isListed(key)), ...source.sharedPages.map(({ key }) => key)];
}

function menu(source: HelpSource, reader: string, current?: string): LinkView[] {
	return menuKeys(source, reader, current).map((key) => ({
		...linkTo(source, key, reader),
		isCurrent: key === current,
		isUnder: sectionNamed(source, key)?.under !== undefined
	}));
}

// The pages before and after `current`, in the menu as that page shows it.
function besideKeys(source: HelpSource, reader: string | undefined, current: string): [string | undefined, string | undefined] {
	const keys = reader === undefined ? [] : menuKeys(source, reader, current);
	const place = keys.indexOf(current);
	return place === -1 ? [undefined, undefined] : [keys[place - 1], keys[place + 1]];
}

function withPurpose(source: HelpSource, reader: string | undefined, link: LinkView, page: string): ListedView {
	return { ...link, purpose: viewOf(source, purposeOf(source, page, reader), reader) };
}

function pictureView(source: HelpSource, section: HelpSection, picture: Picture, reader: string | undefined): PictureView[] {
	const facts = factsOf(source, section.page, picture);
	if (facts === undefined) return [];
	return [
		{
			src: picturePath(section.page, picture.name),
			alt: lineFor(picture.alt, reader),
			width: facts.width,
			height: facts.height
		}
	];
}

function partGroups(source: HelpSource, section: HelpSection, reader: string | undefined, numbers: Map<string, number>): PartGroup[] {
	const view = (words: Part['words']) => linesFor(words, reader).map(({ text }) => viewOf(source, text, reader));
	const noteView = (note: Note): NoteView => ({
		question: viewOf(source, lineFor(note.question, reader), reader),
		answer: viewOf(source, lineFor(note.answer, reader), reader)
	});
	const groups: PartGroup[] = [];
	for (const part of partsFor(section, reader)) {
		if (groups.length === 0 || groups.at(-1)?.heading !== part.group) groups.push({ heading: part.group, parts: [] });
		groups.at(-1)?.parts.push({
			key: part.key,
			number: numbers.get(part.key),
			heading: plainText(lineFor(part.heading, reader)),
			words: view(part.words),
			steps: view(part.steps),
			pages: pagesFor(source, part, reader).map((page) => withPurpose(source, reader, linkTo(source, page, reader), page)),
			pictures: picturesFor(part.pictures, reader).flatMap((picture) => pictureView(source, section, picture, reader)),
			notes: (part.notes ?? []).filter((note) => isFor(note.readers, reader)).map((note) => noteView(note))
		});
	}
	return groups;
}

function sectionBody(source: HelpSource, section: HelpSection, name: string, reader: string | undefined): HelpBody {
	const [screen] = picturesFor(section.screens, reader);
	const found = screen === undefined ? [] : (factsOf(source, section.page, screen)?.markers ?? []);
	const marked = partsFor(section, reader).flatMap((part) => found.filter(({ key }) => key === part.key).map((marker) => ({ part, marker })));
	const markers = marked.map(({ part, marker }, index) => ({
		number: index + 1,
		href: `#${part.key}`,
		name: plainText(lineFor(part.heading, reader)),
		x: marker.x,
		y: marker.y
	}));
	const numbers = new Map(marked.map(({ part }, index) => [part.key, index + 1]));
	const beside: (string | undefined)[] = besideKeys(source, reader, section.page);
	const waits = source.sections.some(({ key, startsWithFirstClient }) => key === section.page && startsWithFirstClient === true);
	return {
		kind: 'section',
		screen: screen && pictureView(source, section, screen, reader)[0],
		markers,
		groups: partGroups(source, section, reader, numbers),
		foot: waits
			? { question: [{ text: `${name} isn't in your menu?` }], answer: viewOf(source, source.firstClientNote, reader) }
			: undefined,
		related: (section.related ?? [])
			.filter(({ to, readers }) => isFor(readers, reader) && !beside.includes(to))
			.map(({ to }) => linkTo(source, to, reader))
	};
}

function bodyOf(source: HelpSource, page: string, name: string, reader: string | undefined): HelpBody {
	const section = sectionOf(source, page);
	if (section === undefined) throw new Error(`Help has no file for "${page}"`);
	if (reader !== undefined && !hasInMenu(source, reader, page)) {
		return { kind: 'notInMenu', words: linesFor(section.notInMenu, reader).map(({ text }) => viewOf(source, text, reader)) };
	}
	return sectionBody(source, section, name, reader);
}

function questionPage(source: HelpSource): HelpPage {
	return {
		path: HELP_PATH,
		heading: HELP.name,
		title: HELP.name,
		description: QUESTION_PURPOSE,
		isIndexed: true,
		canonicalPath: HELP_PATH,
		parents: [],
		purpose: [{ text: QUESTION_PURPOSE }],
		tabs: [],
		menu: [],
		body: {
			kind: 'choice',
			choices: choices(source, undefined),
			others: source.sharedPages.map(({ key }) => withPurpose(source, undefined, linkTo(source, key, undefined), key))
		}
	};
}

function readerPage(source: HelpSource, { key: reader, name }: HelpSource['readers'][number]): HelpPage {
	const purpose = 'Every page, in the order of your menu.';
	return {
		path: helpPath(reader),
		heading: HELP.name,
		title: `${HELP.name}: ${name}`,
		description: purpose,
		isIndexed: true,
		canonicalPath: helpPath(CANONICAL_READER),
		parents: [HELP],
		purpose: [{ text: purpose }],
		tabs: choices(source, undefined, reader),
		menu: [],
		body: {
			kind: 'list',
			pages: menu(source, reader).map((link, index) => withPurpose(source, reader, link, String(menuKeys(source, reader)[index])))
		}
	};
}

// A section for one reader, or one of the pages that are the same for everyone.
function versionPage(source: HelpSource, page: HelpSectionPage | HelpSharedPage, reader?: HelpSource['readers'][number]): HelpPage {
	const body = bodyOf(source, page.key, page.name, reader?.key);
	const purpose = body.kind === 'section' ? purposeOf(source, page.key, reader?.key) : '';
	const parent = sectionNamed(source, page.under);
	const [previous, next] = besideKeys(source, reader?.key, page.key).map((key) => (key === undefined ? undefined : linkTo(source, key, reader?.key)));
	return {
		path: helpPath(reader?.key, page.key),
		heading: page.name,
		title: reader === undefined ? page.name : `${page.name}: ${reader.name}`,
		description: plainText(purpose || purposeOf(source, page.key, reader && CANONICAL_READER)),
		isIndexed: true,
		canonicalPath: helpPath(reader && CANONICAL_READER, page.key),
		parents: [HELP, ...(parent === undefined ? [] : [{ name: parent.name, path: helpPath(reader && CANONICAL_READER, parent.key) }])],
		parent: parent !== undefined && page.isFolded === true ? linkTo(source, parent.key, reader?.key) : undefined,
		purpose: viewOf(source, purpose, reader?.key),
		tabs: reader === undefined ? [] : choices(source, page.key, reader.key),
		menu: reader === undefined ? [] : menu(source, reader.key, page.key),
		previous,
		next,
		body
	};
}

function choicePage(source: HelpSource, page: { key: string; name: string }): HelpPage {
	const purpose = 'Choose how you work, to see the page for you.';
	return {
		path: helpPath(page.key),
		heading: page.name,
		title: page.name,
		description: purpose,
		isIndexed: false,
		canonicalPath: helpPath(page.key),
		parents: [HELP],
		purpose: [{ text: purpose }],
		tabs: [],
		menu: [],
		body: { kind: 'choice', choices: choices(source, page.key), others: [] }
	};
}

/**
 * Every page of Help, the short ones for a section a reader doesn't have
 * included.
 */
export function helpPages(source: HelpSource): HelpPage[] {
	return [
		questionPage(source),
		...source.readers.map((reader) => readerPage(source, reader)),
		...source.sections.map((section) => choicePage(source, section)),
		...source.sharedPages.map((page) => versionPage(source, page)),
		...source.readers.flatMap((reader) => source.sections.map((section) => versionPage(source, section, reader)))
	];
}

/**
 * The addresses for the sitemap: each page search engines are given.
 */
export function sitemapPaths(pages: readonly HelpPage[]): string[] {
	return pages.filter((page) => page.isIndexed && page.canonicalPath === page.path).map((page) => page.path);
}
