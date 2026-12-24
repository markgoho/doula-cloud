/**
 * The layout inside a Contract's prose, which is stored as one text: a line
 * opening with "## " is a section's title, one opening with a bullet is a
 * list item, and any other line is a paragraph. The BFF reads the same
 * layout for the signed PDF (api/internal/contracts/terms_layout.go).
 */
import { mergeFieldLabel, mergeFieldPattern } from './contract.js';

export interface TermsBlock {
	kind: 'heading' | 'bullet' | 'paragraph';
	text: string;
}

const HEADING = '## ';
export const BULLET = '• ';
const bulletMarker = /^[•-] /;

export function termsBlocks(prose: string): TermsBlock[] {
	return prose
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '')
		.map((line) => {
			if (line.startsWith(HEADING)) return { kind: 'heading', text: line.slice(HEADING.length).trim() };
			return bulletMarker.test(line) ? { kind: 'bullet', text: line.slice(BULLET.length).trim() } : { kind: 'paragraph', text: line };
		});
}

export interface TermsSection {
	id: number;
	title: string;
	text: string;
}

/**
What a Practice edits: the words above the first title, then its sections.
*/
export interface Terms {
	opening: string;
	sections: TermsSection[];
}

function joined(blocks: readonly TermsBlock[]): string {
	let text = '';
	for (const [index, block] of blocks.entries()) {
		const isInList = block.kind === 'bullet' && blocks[index - 1]?.kind === 'bullet';
		if (index > 0) text += isInList ? '\n' : '\n\n';
		text += (block.kind === 'bullet' ? BULLET : '') + block.text;
	}
	return text;
}

export function readTerms(prose: string): Terms {
	const opening: TermsBlock[] = [];
	const found: { title: string; blocks: TermsBlock[] }[] = [];
	for (const block of termsBlocks(prose)) {
		if (block.kind === 'heading') found.push({ title: block.text, blocks: [] });
		else (found.at(-1)?.blocks ?? opening).push(block);
	}
	return { opening: joined(opening), sections: found.map(({ title, blocks }, index) => ({ id: index + 1, title, text: joined(blocks) })) };
}

export function writeTerms({ opening, sections }: { opening: string; sections: readonly Omit<TermsSection, 'id'>[] }): string {
	return [opening, ...sections.map(({ title, text }) => `${HEADING}${title.trim()}\n\n${text}`)]
		.map((part) => part.trim())
		.filter((part) => part !== '')
		.join('\n\n');
}

export type TermsPart = { text: string } | { token: string; label: string };

/**
A line's words and the details in it, in order.
*/
export function termsParts(text: string): TermsPart[] {
	const parts: TermsPart[] = [];
	let last = 0;
	for (const match of text.matchAll(mergeFieldPattern)) {
		if (match.index > last) parts.push({ text: text.slice(last, match.index) });
		parts.push({ token: match[0], label: mergeFieldLabel(match[1]!).replaceAll('_', ' ') });
		last = match.index + match[0].length;
	}
	if (last < text.length) parts.push({ text: text.slice(last) });
	return parts;
}

/** A place left to fill in: words in square brackets, or a run of
 * underscores. Mirrors blankPattern in terms_layout.go. */
const blankPattern = /\[[^[\]\n]*\]|_{3,}/g;

export function blanksIn(text: string): { start: number; text: string }[] {
	const words = text.replaceAll(mergeFieldPattern, (token) => ' '.repeat(token.length));
	return words.matchAll(blankPattern).map((match) => ({ start: match.index, text: match[0] })).toArray();
}

export const openingId = 'contract-opening';
export const sectionFieldId = (id: number) => `contract-section-${id}`;
export const sectionTitleId = (id: number) => `contract-section-${id}-title`;

export interface TermsProblem {
	message: string;
	targetId?: string;
	sectionId?: number;
}

/**
What has to be settled before the terms can be saved, in the order it is read.
*/
export function termsProblems({ opening, sections }: Terms): TermsProblem[] {
	if (writeTerms({ opening, sections }) === '') return [{ message: 'Write your terms' }];
	return [
		...blanksIn(opening).map(({ text }) => ({ message: `Fill in ${text}`, targetId: openingId })),
		...sections.flatMap(({ id, title, text }) => [
			...(title.trim() === '' ? [{ message: 'Name this section', targetId: sectionTitleId(id), sectionId: id }] : []),
			...blanksIn(`${title}\n${text}`).map((blank) => ({ message: `Fill in ${blank.text} under ${title.trim() || 'the unnamed section'}`, targetId: sectionFieldId(id), sectionId: id }))
		])
	];
}

export interface Edit {
	value: string;
	caret: number;
}

const lineStart = (value: string, at: number) => value.lastIndexOf('\n', at - 1) + 1;

/**
Enter: the next paragraph, the next bullet, or the end of a list whose last bullet is empty.
*/
export function breakLine(value: string, start: number, end: number): Edit {
	const from = lineStart(value, start);
	const line = value.slice(from, start);
	const after = value.slice(end);
	if (line === BULLET) return { value: value.slice(0, from) + after, caret: from };
	if (line.startsWith(BULLET)) return { value: `${value.slice(0, start)}\n${BULLET}${after}`, caret: start + 1 + BULLET.length };
	if (line === '') return { value: value.slice(0, start) + after, caret: start };
	return { value: `${value.slice(0, start)}\n\n${after.replace(/^\n+/, '')}`, caret: start + 2 };
}

/**
Backspace where it takes more than one character: a bullet, or the space between two paragraphs.
*/
export function joinLine(value: string, caret: number): Edit | undefined {
	const before = value.slice(0, caret);
	const length = before.slice(lineStart(value, caret)) === BULLET ? BULLET.length : (before.endsWith('\n\n') ? 2 : 0);
	return length === 0 ? undefined : { value: before.slice(0, -length) + value.slice(caret), caret: caret - length };
}

/**
Makes every line from start to end a bullet, or a paragraph where all of them already are.
*/
export function toggleBullets(value: string, start: number, end: number): Edit {
	const from = lineStart(value, start);
	const next = value.indexOf('\n', end);
	const to = next === -1 ? value.length : next;
	const lines = value.slice(from, to).split('\n').filter((line, _index, all) => line !== '' || all.length === 1);
	const isList = lines.every((line) => line.startsWith(BULLET));
	const text = isList ? lines.map((line) => line.slice(BULLET.length)).join('\n\n') : lines.map((line) => (line.startsWith(BULLET) ? line : BULLET + line)).join('\n');
	return { value: value.slice(0, from) + text + value.slice(to), caret: from + text.length };
}

/**
Pasted text, with whatever its bullets were drawn as made ours.
*/
export function tidyPasted(text: string): string {
	return text.replaceAll('\r', '').replaceAll(/^[ \t]*[•●▪■◦○*·–-][ \t]+/gm, () => BULLET);
}
