/*
 * #776's mechanism: unwrap hard-wrapped markdown prose back to one line
 * per paragraph, list item and blockquote, without touching a fenced code
 * block, a table, a heading, front matter, a link reference definition, or
 * a deliberate hard break (trailing two spaces or a trailing backslash).
 * CLAUDE.md states the rule this enforces -- a single `\n` inside a
 * markdown paragraph is a soft break that GitHub's renderer reflows, so a
 * hard-wrapped file only reads as truncated to a raw viewer (`gh issue
 * view`, a diff, the API).
 *
 * `unwrapProse` is a source-level line transform, not a parse-and-
 * reserialize through a full markdown AST: a reserializer normalizes
 * bullet characters, blank-line counts and spacing it was never asked to
 * touch, which would turn a prose-only fix into a reformat of the whole
 * tree. This walks CommonMark's own block grammar (fence, ATX heading,
 * thematic break, link reference definition, table, blockquote, list
 * item, paragraph) just far enough to know which lines are one
 * paragraph's wrap and which are a different construct, and changes only
 * the wrapped ones.
 *
 * `unwrapProse` is also the gate: `prose.usage.spec.ts` asserts it is a
 * no-op across every in-scope file, in the mold of `adrNumbers.usage.
 * spec.ts` and `spelling.usage.spec.ts` -- a PR that reintroduces a
 * wrapped paragraph makes `unwrapProse` change the file again and fails
 * the same check the #776 migration itself ran. Unlike those two, the
 * logic lives in its own module rather than inside the spec: the one-off
 * migration that unwrapped the existing tree needed to call it from a
 * plain script, outside the Vitest runner that importing a `*.spec.ts`
 * file would have pulled in.
 *
 * One construct is GitHub's, not CommonMark's: a GitHub Alert
 * (`> [!WARNING]`, `> [!NOTE]`, ...) only renders as the colored callout
 * if its `[!TYPE]` marker sits alone on the blockquote's first line.
 * CommonMark itself sees no reason not to join that line into the
 * sentence after it -- they're lazy continuation of one paragraph, no
 * blank line between them -- and joining them is exactly what silently
 * broke `docs/research/stripe-connect-platform-fee-norms.md`'s warning
 * box during #776's own migration (caught by code review, not by the
 * rendered-HTML diff, since the `marked` renderer used for that diff
 * doesn't implement GitHub's Alert extension either). `ALERT_MARKER_RE`
 * is handled the same way a heading is: always its own line.
 */

import { type NonEmpty, nonEmptyOf } from './nonEmpty.js';
import { groupsOf } from './regexGroups.js';

const FENCE_RE = /^ {0,3}(?<fence>`{3,}|~{3,})/;
const FENCE_CLOSE_RE = /^ {0,3}(?<fence>`{3,}|~{3,})\s*$/;
const HEADING_RE = /^ {0,3}#{1,6}(?:\s|$)/;
const THEMATIC_BREAK_RE = /^ {0,3}(?:-\s*){3,}$|^ {0,3}(?:\*\s*){3,}$|^ {0,3}(?:_\s*){3,}$/;
const LINK_REF_DEF_RE = /^\[[^\]]+\]:\s*\S/;
const ALERT_MARKER_RE = /^\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const BLOCKQUOTE_RE = /^ {0,3}>(?<space> ?)(?<text>.*)$/;
const LIST_ITEM_RE = /^(?<indent>\s*)(?<marker>[-*+]|\d{1,9}[.)])(?<spacing>\s+)(?<tail>.*)$/;
const TABLE_DELIMITER_RE = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/;

function isBlank(line: string): boolean {
	return line.trim() === '';
}

function leadingSpaces(line: string): number {
	return line.length - line.replace(/^ +/, '').length;
}

type Block = { lines: NonEmpty<string>; nextIndex: number };

function isFenceClose(line: string, fenceChar: string, fenceLength: number): boolean {
	const match = FENCE_CLOSE_RE.exec(line);
	if (match === null) return false;
	const { fence } = groupsOf(match, 'fence');
	return fence.startsWith(fenceChar) && fence.length >= fenceLength;
}

function isTableRow(line: string): boolean {
	return line.includes('|');
}

function isTableStart(line: string, next: string): boolean {
	return isTableRow(line) && TABLE_DELIMITER_RE.test(next.trim());
}

function nextNonBlank(lines: readonly string[], from: number): string | undefined {
	return lines.slice(from).find((line) => !isBlank(line));
}

// The lines a fence swallows verbatim after its opening line, up to and
// including whichever line closes it (or to the end of the file, if none
// does). Its own single loop, rather than nested inside `unwrapNonEmpty`'s,
// so the `break` that ends it is not a nested-loop break.
function scanFence(
	lines: readonly string[],
	startIndex: number,
	fenceChar: string,
	fenceLength: number
): { fenceLines: string[]; nextIndex: number } {
	const fenceLines: string[] = [];
	let index = startIndex;
	for (let line = lines[index]; line !== undefined; line = lines[index]) {
		fenceLines.push(line);
		const isClosed = isFenceClose(line, fenceChar, fenceLength);
		index++;
		if (isClosed) break;
	}
	return { fenceLines, nextIndex: index };
}

// A blockquote's own lines, with the `>` marker (and the one space after
// it, if there was one) already stripped off each. The first is the line
// that opened the quote, so the result is never empty.
function collectBlockquoteInner(
	lines: readonly string[],
	firstText: string,
	startIndex: number
): { inner: NonEmpty<string>; nextIndex: number } {
	const inner: NonEmpty<string> = [firstText];
	let index = startIndex;
	for (let line = lines[index]; line !== undefined; line = lines[index]) {
		const match = BLOCKQUOTE_RE.exec(line);
		if (!match) break;
		inner.push(groupsOf(match, 'text').text);
		index++;
	}
	return { inner, nextIndex: index };
}

// A list item's own lines after its marker line, dedented by the
// marker's content column -- including a blank line that separates two
// paragraphs of a loose item, but not one that ends the item.
function collectListItemInner(
	lines: readonly string[],
	startIndex: number,
	contentColumn: number
): { inner: string[]; nextIndex: number } {
	const inner: string[] = [];
	let index = startIndex;
	for (let line = lines[index]; line !== undefined; line = lines[index]) {
		if (isBlank(line)) {
			const lookahead = nextNonBlank(lines, index);
			if (lookahead !== undefined && leadingSpaces(lookahead) >= contentColumn) {
				inner.push('');
				index++;
				continue;
			}
			break;
		}
		if (leadingSpaces(line) < contentColumn) break;
		inner.push(line.slice(contentColumn));
		index++;
	}
	return { inner, nextIndex: index };
}

// Every construct a paragraph's own wrap must stop at, whether it is
// meeting that construct fresh or meeting it as a would-be continuation
// line. Table is checked last because it alone needs the next line too.
function isOtherBlockStart(line: string, next: string | undefined): boolean {
	return (
		FENCE_RE.test(line) ||
		HEADING_RE.test(line) ||
		THEMATIC_BREAK_RE.test(line) ||
		LINK_REF_DEF_RE.test(line) ||
		ALERT_MARKER_RE.test(line) ||
		BLOCKQUOTE_RE.test(line) ||
		LIST_ITEM_RE.test(line) ||
		(next !== undefined && isTableStart(line, next))
	);
}

type Segment = { texts: NonEmpty<string>; hardBreak: string };

// A hard break is a line (other than the paragraph's last) ending in two
// or more spaces or a single trailing backslash.
function segmentLine(raw: string, isLast: boolean): { text: string; hardBreak: string } {
	if (!isLast && / {2,}$/.test(raw)) return { text: raw.trim(), hardBreak: '  ' };
	if (!isLast && /(?:^|[^\\])\\$/.test(raw)) return { text: raw.replace(/\\$/, '').trim(), hardBreak: '\\' };
	return { text: raw.trim(), hardBreak: '' };
}

function renderSegment({ texts, hardBreak }: Segment): string {
	return `${texts.join(' ')}${hardBreak}`;
}

// One paragraph's worth of source lines, joined into as few output lines
// as a deliberate hard break demands -- one for a paragraph with none,
// one per segment for a paragraph that has them. The hard-break marker is
// preserved on the joined line it closes, never absorbed as ordinary wrap.
function joinParagraph([head, ...tail]: NonEmpty<string>): NonEmpty<string> {
	const first = segmentLine(head, tail.length === 0);
	let current: Segment = { texts: [first.text], hardBreak: first.hardBreak };
	const segments: NonEmpty<Segment> = [current];
	for (const [index, raw] of tail.entries()) {
		const { text, hardBreak } = segmentLine(raw, index === tail.length - 1);
		if (current.hardBreak === '') {
			current.texts.push(text);
			current.hardBreak = hardBreak;
		} else {
			current = { texts: [text], hardBreak };
			segments.push(current);
		}
	}
	const [firstSegment, ...otherSegments] = segments;
	return [renderSegment(firstSegment), ...otherSegments.map((segment) => renderSegment(segment))];
}

function readFence(lines: readonly string[], index: number, line: string, fence: string): Block {
	const { fenceLines, nextIndex } = scanFence(lines, index + 1, fence.charAt(0), fence.length);
	return { lines: [line, ...fenceLines], nextIndex };
}

function readTable(lines: readonly string[], index: number, line: string, delimiter: string): Block {
	const rows: string[] = [];
	let nextIndex = index + 2;
	for (let row = lines[nextIndex]; row !== undefined && !isBlank(row) && isTableRow(row); row = lines[nextIndex]) {
		rows.push(row);
		nextIndex++;
	}
	return { lines: [line, delimiter, ...rows], nextIndex };
}

function quote(text: string): string {
	return text === '' ? '>' : `> ${text}`;
}

function readBlockquote(lines: readonly string[], index: number, firstText: string): Block {
	const { inner, nextIndex } = collectBlockquoteInner(lines, firstText, index + 1);
	const [head, ...rest] = unwrapNonEmpty(inner);
	return { lines: [quote(head), ...rest.map((text) => quote(text))], nextIndex };
}

function readListItem(lines: readonly string[], index: number, itemMatch: RegExpExecArray): Block {
	const { indent, marker, spacing, tail } = groupsOf(itemMatch, 'indent', 'marker', 'spacing', 'tail');
	const contentColumn = indent.length + marker.length + spacing.length;
	const { inner: rest, nextIndex } = collectListItemInner(lines, index + 1, contentColumn);
	const [head, ...continuation] = unwrapNonEmpty([tail, ...rest]);
	return {
		lines: [
			`${indent}${marker}${spacing}${head}`,
			...continuation.map((contLine) => (contLine === '' ? '' : ' '.repeat(contentColumn) + contLine))
		],
		nextIndex
	};
}

// By the time a line reaches here no other construct claimed it, so it
// opens the paragraph and the loop only has to find where the wrap ends.
function readParagraph(lines: readonly string[], index: number, line: string): Block {
	const paragraph: NonEmpty<string> = [line];
	let nextIndex = index + 1;
	for (
		let next = lines[nextIndex];
		next !== undefined && !isBlank(next) && !isOtherBlockStart(next, lines[nextIndex + 1]);
		next = lines[nextIndex]
	) {
		paragraph.push(next);
		nextIndex++;
	}
	return { lines: joinParagraph(paragraph), nextIndex };
}

// The one construct that starts at `lines[index]` (`line`), read through to
// its end. Every branch returns the lines it consumed, at least `line`.
function readBlock(lines: readonly string[], index: number, line: string): Block {
	if (isBlank(line)) return { lines: [line], nextIndex: index + 1 };

	const fenceMatch = FENCE_RE.exec(line);
	if (fenceMatch) return readFence(lines, index, line, groupsOf(fenceMatch, 'fence').fence);

	if (
		HEADING_RE.test(line) ||
		THEMATIC_BREAK_RE.test(line) ||
		LINK_REF_DEF_RE.test(line) ||
		ALERT_MARKER_RE.test(line)
	) {
		return { lines: [line], nextIndex: index + 1 };
	}

	const next = lines[index + 1];
	if (next !== undefined && isTableStart(line, next)) return readTable(lines, index, line, next);

	const quoteMatch = BLOCKQUOTE_RE.exec(line);
	if (quoteMatch) return readBlockquote(lines, index, groupsOf(quoteMatch, 'text').text);

	const itemMatch = LIST_ITEM_RE.exec(line);
	if (itemMatch) return readListItem(lines, index, itemMatch);

	return readParagraph(lines, index, line);
}

// Re-walks CommonMark's own block grammar far enough to tell a
// paragraph's wrap from every other construct, recursing into a
// blockquote's or a list item's own content with the quote marker or the
// item's indent stripped, so a paragraph nested inside either is
// unwrapped the same way a top-level one is. Each block read yields at
// least its own line, so a non-empty input stays non-empty.
function unwrapNonEmpty(lines: NonEmpty<string>): NonEmpty<string> {
	const firstBlock = readBlock(lines, 0, lines[0]);
	const out = firstBlock.lines;
	let index = firstBlock.nextIndex;
	for (let line = lines[index]; line !== undefined; line = lines[index]) {
		const block = readBlock(lines, index, line);
		out.push(...block.lines);
		index = block.nextIndex;
	}
	return out;
}

function unwrapLines(lines: readonly string[]): string[] {
	const nonEmpty = nonEmptyOf(lines);
	return nonEmpty === undefined ? [] : unwrapNonEmpty(nonEmpty);
}

// YAML front matter, recognized only at the very top of the file (as in
// `docs/design/directions/*.DESIGN.md`), passed through untouched -- it
// is data, not prose, and a `---` inside it is not a thematic break.
function splitFrontMatter(lines: readonly string[]): { frontMatter: string[]; body: string[] } {
	if (lines[0] !== '---') return { frontMatter: [], body: [...lines] };
	for (let index = 1; index < lines.length; index++) {
		if (lines[index] === '---') {
			return { frontMatter: lines.slice(0, index + 1), body: lines.slice(index + 1) };
		}
	}
	return { frontMatter: [], body: [...lines] };
}

export function unwrapProse(source: string): string {
	const hasTrailingNewline = source.endsWith('\n');
	const allLines = source.split('\n');
	const lines = hasTrailingNewline ? allLines.slice(0, -1) : allLines;
	const { frontMatter, body } = splitFrontMatter(lines);
	const result = [...frontMatter, ...unwrapLines(body)];
	return result.join('\n') + (hasTrailingNewline ? '\n' : '');
}
