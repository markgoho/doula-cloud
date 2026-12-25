import { NAMES_CLIENT_AFTER_A_LOSS, neverPublicIn } from '../../../../app/src/copy/neverPublic.js';
import {
	hasDoubleHyphen,
	lowercasePhrases,
	pronounsIn,
	refusedForms,
	hasLogIn,
	hasLoginNoun,
	STAFF_AS_ACTOR_FORM
} from '../../../../app/src/copy/rules.js';
import { gradeOf, sentencesOf, wordsOf } from './reading.js';
import type { HelpSection, Line, StruckLine, Words } from './section.js';
import { hasInMenu, partsFor, picturesFor, type HelpSource } from './source.js';
import { isFor, linesFor, plainText, runsOf } from './words.js';

/**
 * What the words of Help may not do. The app's own copy rules come from
 * app/src/copy/rules.ts, which its screens are held to too.
 */

const MOST_WORDS = 20;
const MOST_GRADE = 6;
// Under this many words a grade says little, so a section is scored across all its readers.
const FEWEST_TO_SCORE = 100;

// A dash that adds a thought. "9–5" is a range, and "on-call" is a word.
const DASH = /—|\s[–-]+(?:\s|$)|^[–-]+\s|–\s/;
const US = /\b(?:[Oo]ur|[Oo]urs|[Oo]urselves|us|[Ww]e)\b/;
const ME = /\bI\b/;

/**
 * What one line may not say, wherever on a page it stands.
 */
export function lineProblems(text: string, struckLines: readonly StruckLine[]): string[] {
	const plain = plainText(text);
	const ours = runsOf(text)
		.filter((run) => run.isLabel === undefined)
		.map((run) => run.text)
		.join(' ');
	const problems = [
		...pronounsIn(plain).map((word) => `says "${word}" for a person.`),
		...lowercasePhrases(plain).map((phrase) => `says "${phrase}" with no capital.`),
		...refusedForms(plain).map((say) => `uses other words than the app does. Say "${say}".`),
		...(hasLogIn(plain) ? ['says "log in". Say "sign in".'] : []),
		...(hasLoginNoun(plain) ? ['says "login". Say "account".'] : []), // voice:ignore: the word this check refuses
		...(STAFF_AS_ACTOR_FORM.test(plain) ? ['has Staff as the one who acts. Say who does it, or "you".'] : []),
		...(US.exec(ours) ?? []).map((word) => `says "${word}". Say what DoulaCloud does, or "you".`),
		...(ME.test(ours) ? ['says "I". Only the line with hello@doula.cloud may.'] : []),
		...(hasDoubleHyphen(plain) || DASH.test(plain) ? ['adds a thought with a dash. Make it two sentences.'] : []),
		...neverPublicIn(plain).map(({ what, found }) => `says "${found}", ${what}, which no page or picture may show.`),
		...(NAMES_CLIENT_AFTER_A_LOSS.test(plain) ? ['names the Client after a loss, who is in no picture.'] : []),
		...struckLines
			.filter((struck) => ` ${normal(plain)} `.includes(` ${normal(plainText(struck.text))} `))
			.map((struck) => `is back word for word, and was struck on ${struck.on}: ${struck.why}`)
	];
	return problems.map((problem) => `${problem} In: "${text}"`);
}

// A line as it is compared with a struck one: its words, and nothing else.
function normal(text: string): string {
	return text
		.toLowerCase()
		.replaceAll('’', "'")
		.replaceAll(/[^\d'a-z]+/g, ' ')
		.trim();
}

function longSentences({ text, longSentence = '' }: Line): string[] {
	if (longSentence.trim() !== '') return [];
	return sentencesOf(plainText(text))
		.map((sentence) => ({ sentence, count: wordsOf(sentence).length }))
		.filter(({ count }) => count > MOST_WORDS)
		.map(({ sentence, count }) => `has a sentence of ${count} words, and ${MOST_WORDS} is the most: "${sentence}"`);
}

interface VersionLines {
	// Paragraphs, steps and notes: what the grade and the length are about.
	read: Line[];
	// Headings and text alternatives.
	rest: Line[];
}

function versionLines(source: HelpSource, section: HelpSection, reader: string | undefined): VersionLines {
	const lines = (...words: (Words | undefined)[]) => words.flatMap((each) => linesFor(each, reader));
	if (reader !== undefined && source.sections.some(({ key }) => key === section.page) && !hasInMenu(source, reader, section.page)) {
		return { read: lines(section.notInMenu), rest: [] };
	}
	const parts = partsFor(section, reader);
	const pictures = [section.screens, ...parts.map((part) => part.pictures)].flatMap((each) => picturesFor(each, reader));
	const notes = parts.flatMap((part) => part.notes ?? []).filter((note) => isFor(note.readers, reader));
	return {
		read: [
			...lines(section.purpose),
			...parts.flatMap((part) => lines(part.words, part.steps)),
			...notes.flatMap((note) => lines(note.question, note.answer))
		],
		rest: [...parts.flatMap((part) => lines(part.group, part.heading)), ...pictures.flatMap((picture) => lines(picture.alt))]
	};
}

function gradeProblems(source: HelpSource, section: HelpSection, read: readonly Line[]): string[] {
	const own = read.map(({ text }) => plainText(text));
	const isShort = own.flatMap((text) => wordsOf(text)).length < FEWEST_TO_SCORE;
	const every = source.readers.flatMap(({ key }) => versionLines(source, section, key).read).map(({ text }) => plainText(text));
	const scored = isShort ? [...new Set([...own, ...every])] : own;
	const grade = gradeOf(scored);
	if (grade <= MOST_GRADE) return [];
	const [hardest] = scored.toSorted((one, other) => gradeOf([other]) - gradeOf([one]));
	return [
		`reads at grade ${grade.toFixed(1)}${isShort ? ' across all its readers' : ''}, and ${MOST_GRADE} is the most. The hardest line: "${hardest}"`
	];
}

/**
 * What is wrong with the words one reader gets of a section.
 */
export function wordProblems(source: HelpSource, section: HelpSection, reader: string | undefined): string[] {
	const { read, rest } = versionLines(source, section, reader);
	return [
		...[...read, ...rest].flatMap(({ text }) => lineProblems(text, source.struckLines)),
		...read.flatMap((line) => longSentences(line)),
		...gradeProblems(source, section, read)
	];
}

/**
 * What is wrong with the one line that is not in a section's file.
 */
export function firstClientNoteProblems(source: HelpSource): string[] {
	const text = source.firstClientNote;
	return [...lineProblems(text, source.struckLines), ...longSentences({ text })].map((problem) => `the note on the first Client, ${problem}`);
}
