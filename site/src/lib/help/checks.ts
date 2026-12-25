import type { HelpSection, Picture, Words } from './section.js';
import {
	factsOf,
	hasInMenu,
	isShared,
	pageNamed,
	partsFor,
	PICTURES_KEY,
	picturesFor,
	sectionOf,
	splitTarget,
	type HelpSource
} from './source.js';
import { CANONICAL_READER } from './pages.js';
import { firstClientNoteProblems, wordProblems } from './wordChecks.js';
import { isFor, linesFor, runsOf } from './words.js';

/**
 * What is wrong with Help, one line for each thing, with the section, the
 * reader and the words it is about. A build of the site fails on any.
 *
 * While Help is closed, a section may be missing, and one that says it isn't
 * finished may lack pictures. Neither is let off once it is open.
 */
export function helpProblems(source: HelpSource, isOpen: boolean): string[] {
	return [
		...listProblems(source),
		...firstClientNoteProblems(source),
		...repeated(source.written.map(({ page }) => page)).map((page) => `${page}: has two files.`),
		...source.written.flatMap((section) => sectionProblems(source, section, isOpen)),
		...(isOpen ? openingProblems(source) : [])
	];
}

/**
 * The source itself, or an error that lists all that is wrong with it.
 */
export function checked(source: HelpSource, isOpen: boolean): HelpSource {
	const problems = helpProblems(source, isOpen);
	if (problems.length > 0) throw new Error(`Help can't be built (site/src/lib/help):\n${problems.join('\n')}`);
	return source;
}

const MOST_NEXT = 3;

function repeated(keys: readonly string[]): string[] {
	return keys.filter((key, index) => keys.indexOf(key) !== index);
}

function listProblems(source: HelpSource): string[] {
	const names = [
		...source.readers.map(({ key }) => key),
		...source.sections.map(({ key }) => key),
		...source.sharedPages.map(({ key }) => key),
		PICTURES_KEY
	];
	const sections = source.sections.map(({ key }) => key);
	const canonical = source.menus[CANONICAL_READER] ?? [];
	return [
		...repeated(names).map((name) => `"${name}" is on Help's page lists twice, so its address would mean two pages.`),
		...sections
			.filter((key) => !canonical.includes(key))
			.map((key) => `${key}: ${CANONICAL_READER} doesn't have it, and search engines are given that reader's version.`),
		...source.readers.flatMap(({ key: reader }) =>
			(source.menus[reader] ?? [])
				.filter((key) => !sections.includes(key))
				.map((key) => `${reader}'s menu has "${key}", which is not a section.`)
		)
	];
}

function openingProblems(source: HelpSource): string[] {
	return [
		...[...source.sections, ...source.sharedPages]
			.filter(({ key }) => sectionOf(source, key) === undefined)
			.map(({ key }) => `${key}: not written yet, and Help is open.`),
		...source.written.filter((section) => !section.isFinished).map(({ page }) => `${page}: not finished, and Help is open.`)
	];
}

function sectionProblems(source: HelpSource, section: HelpSection, isOpen: boolean): string[] {
	const { page } = section;
	if (pageNamed(source, page) === undefined) return [`${page}: has a file, and is not on Help's page list.`];
	const keys = section.parts.map(({ key }) => key);
	const readers = isShared(source, page) ? [undefined] : source.readers.map(({ key }) => key);
	return [
		...repeated(keys).map((key) => `${page}: two parts have the key "${key}".`),
		...byReader(
			readers.flatMap((reader) =>
				[
					...(reader === undefined || hasInMenu(source, reader, page)
						? versionProblems(source, section, reader, isOpen)
						: notInMenuProblems(source, section, reader, isOpen)),
					...wordProblems(source, section, reader)
				].map((problem) => ({ problem, reader }))
			)
		).map((problem) => `${page}, ${problem}`)
	];
}

// A line several readers share is wrong once, for all of them.
function byReader(found: readonly { problem: string; reader: string | undefined }[]): string[] {
	const readers = Map.groupBy(found, ({ problem }) => problem);
	return [...readers].map(([problem, each]) =>
		[[...new Set(each.flatMap(({ reader }) => reader ?? []))].join(' and '), problem].filter((words) => words !== '').join(', ')
	);
}

function notInMenuProblems(source: HelpSource, section: HelpSection, reader: string, isOpen: boolean): string[] {
	const lines = linesFor(section.notInMenu, reader).map(({ text }) => text);
	return [
		...(lines.length === 0 ? ["isn't in the menu, and notInMenu has no line that says so."] : []),
		...lines.flatMap((line) => linkProblems(source, line, reader, isOpen))
	];
}

function versionProblems(source: HelpSource, section: HelpSection, reader: string | undefined, isOpen: boolean): string[] {
	const parts = partsFor(section, reader);
	const next = (section.next ?? []).filter((each) => isFor(each.readers, reader));
	const screens = picturesFor(section.screens, reader);
	const markers = screens.flatMap((screen) => factsOf(source, section.page, screen)?.markers ?? []);
	const isMarked = section.isFinished && screens.length > 0;
	const every = [
		section.purpose,
		...parts.flatMap(({ words, steps }) => [words, steps]),
		...parts.flatMap(({ notes = [] }) => notes.filter((note) => isFor(note.readers, reader)).flatMap(({ question, answer }) => [question, answer]))
	];
	return [
		...oneLine(section.purpose, reader, 'purpose'),
		...(parts.length === 0 ? ['has no parts.'] : []),
		...(screens.length > 1 ? ['has two whole screens.'] : []),
		...(section.isFinished && screens.length === 0 && pageNamed(source, section.page)?.hasScreen !== false
			? ['has no picture of the whole screen.']
			: []),
		...pictureProblems(source, section, screens, reader),
		...markers.filter(({ key }) => parts.every((part) => part.key !== key)).map(({ key }) => `has a marker for "${key}", and no part with that key.`),
		...parts.flatMap((part) => {
			const notes = (part.notes ?? []).filter((note) => isFor(note.readers, reader));
			return [
				...oneLine(part.heading, reader, 'heading'),
				...(linesFor(part.words, reader).length + linesFor(part.steps, reader).length === 0 ? ['has no words and no steps.'] : []),
				...pictureProblems(source, section, picturesFor(part.pictures, reader), reader),
				...notes.flatMap((note) => [...oneLine(note.question, reader, 'question'), ...oneLine(note.answer, reader, 'answer')]),
				...(isMarked && part.isOnScreen !== false && markers.every(({ key }) => key !== part.key)
					? ['has no marker on the whole screen. Say isOnScreen: false if none should point at it.']
					: [])
			].map((problem) => `"${part.key}" ${problem}`);
		}),
		...(next.length > MOST_NEXT ? [`has ${next.length} pages to read next, and ${MOST_NEXT} is the most.`] : []),
		...next.flatMap(({ to }) => targetProblems(source, to, reader, isOpen).map((problem) => `read next: ${problem}`)),
		...every.flatMap((words) => linesFor(words, reader)).flatMap(({ text }) => linkProblems(source, text, reader, isOpen))
	];
}

function oneLine(words: Words, reader: string | undefined, place: string): string[] {
	const lines = linesFor(words, reader).filter(({ text }) => text.trim() !== '');
	return lines.length === 1 ? [] : [`has ${lines.length} lines where its ${place} takes one.`];
}

function pictureProblems(source: HelpSource, section: HelpSection, pictures: readonly Picture[], reader: string | undefined): string[] {
	return pictures.flatMap((picture) => [
		...oneLine(picture.alt, reader, `text alternative for the picture "${picture.name}"`),
		...(section.isFinished && factsOf(source, section.page, picture) === undefined ? [`has no picture "${picture.name}".`] : [])
	]);
}

function linkProblems(source: HelpSource, line: string, reader: string | undefined, isOpen: boolean): string[] {
	return runsOf(line).flatMap(({ to }) =>
		to === undefined ? [] : targetProblems(source, to, reader, isOpen).map((problem) => `${problem} In: "${line}"`)
	);
}

// Where a link goes nowhere, why.
function targetProblems(source: HelpSource, target: string, reader: string | undefined, isOpen: boolean): string[] {
	if (target.startsWith('/')) return source.hasSitePage(target) ? [] : [`the site has no page at ${target}.`];
	const { page, part } = splitTarget(target);
	if (pageNamed(source, page) === undefined) return [`Help has no page "${page}".`];
	const isOneReaders = reader !== undefined && !isShared(source, page);
	if (isOneReaders && !hasInMenu(source, reader, page)) return [`this reader doesn't have "${page}".`];
	if (reader === undefined && part !== undefined && !isShared(source, page)) {
		return [`a page that is the same for everyone can link to "${page}", and not to a part of it.`];
	}
	const section = sectionOf(source, page);
	if (section === undefined) return isOpen ? [`"${page}" isn't written yet.`] : [];
	if (part === undefined || partsFor(section, isOneReaders ? reader : undefined).some(({ key }) => key === part)) return [];
	return isOpen || section.isFinished ? [`"${page}" has no part "${part}" for this reader.`] : [];
}
