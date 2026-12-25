import type { Line, Words } from './section.js';

/**
 * A run of a line: plain, a button or label in bold, or a link to `to`.
 */
export interface Run {
	text: string;
	isLabel?: true;
	to?: string;
}

const MARKS = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function runsOf(text: string): Run[] {
	const runs: Run[] = [];
	let end = 0;
	for (const match of text.matchAll(MARKS)) {
		if (match.index > end) runs.push({ text: text.slice(end, match.index) });
		const [whole, label, linked, to] = match;
		runs.push(label === undefined ? { text: String(linked), to } : { text: label, isLabel: true });
		end = match.index + whole.length;
	}
	if (end < text.length) runs.push({ text: text.slice(end) });
	return runs;
}

export function plainText(text: string): string {
	return runsOf(text)
		.map((run) => run.text)
		.join('');
}

export function isFor(readers: readonly string[] | undefined, reader: string | undefined): boolean {
	return readers === undefined || (reader !== undefined && readers.includes(reader));
}

/**
 * Every line, for all of its readers.
 */
export function allLines(words: Words | undefined): Line[] {
	if (words === undefined) return [];
	const list: readonly (string | Line)[] = typeof words === 'string' || 'text' in words ? [words] : words;
	return list.map((line) => (typeof line === 'string' ? { text: line } : line));
}

/**
 * The lines one reader gets. A page that is the same for everyone has no
 * reader, and gets the lines that name none.
 */
export function linesFor(words: Words | undefined, reader: string | undefined): Line[] {
	return allLines(words).filter((line) => isFor(line.readers, reader));
}

/**
 * The first of them, where a place holds one.
 */
export function lineFor(words: Words | undefined, reader: string | undefined): string {
	return linesFor(words, reader)[0]?.text ?? '';
}
