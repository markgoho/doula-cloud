import { readFileSync } from 'node:fs';

/*
 * Shared by every spec that greps quoted string literals across the app
 * for a banned word or pattern -- first `formErrors.usage.spec.ts` (#467),
 * now `copy.pronoun.usage.spec.ts` (#463). Both ask "what quoted text does
 * this file carry, once its comments are gone" and differ only in what
 * they then look for in that text, so the walk itself belongs in one
 * place rather than two copies that would drift.
 */

/*
 * Strips comments, then returns what is left of each line.
 *
 * Block comments (`<!-- -->` and slash-star) are tracked across lines. A
 * `//` line comment is only recognized where the line *starts* with it,
 * which is how every one in this repo is written, and which is what stops
 * a `https://` inside a string being read as the start of a comment.
 */
export function withoutComments(source: string): string[] {
	const lines = source.split('\n');
	const out: string[] = [];
	let openBlock: '-->' | '*/' | undefined;

	for (const raw of lines) {
		let text = raw;

		if (openBlock) {
			const close = text.indexOf(openBlock);
			if (close === -1) {
				out.push('');
				continue;
			}
			text = text.slice(close + openBlock.length);
			openBlock = undefined;
		}

		if (text.trimStart().startsWith('//')) {
			out.push('');
			continue;
		}

		// Whole comments on one line go first, so the "did one open and stay
		// open" check below only ever sees a genuinely unterminated marker.
		text = text.replaceAll(/<!--.*?-->/gs, '').replaceAll(/\/\*.*?\*\//gs, '');

		const htmlOpen = text.lastIndexOf('<!--');
		const blockOpen = text.lastIndexOf('/*');
		if (htmlOpen !== -1 && htmlOpen > blockOpen) {
			openBlock = '-->';
			text = text.slice(0, htmlOpen);
		} else if (blockOpen !== -1) {
			openBlock = '*/';
			text = text.slice(0, blockOpen);
		}

		out.push(text);
	}
	return out;
}

export const QUOTED = /'([^'\\\n]*)'|"([^"\\\n]*)"|`([^`\\]*)`/g;

export interface QuotedLine {
	line: number;
	text: string;
}

/**
 * Every quoted string literal in `source`, comments already stripped, one
 * entry per match. Pure and file-independent, so a test can hand it a
 * literal string rather than a path on disk -- `quotedStrings` below is the
 * thin file-reading wrapper the specs actually call.
 */
export function quotedStringsInSource(source: string): QuotedLine[] {
	const found: QuotedLine[] = [];
	const lines = withoutComments(source);

	for (const [index, line] of lines.entries()) {
		for (const match of line.matchAll(QUOTED)) {
			// One of the three alternatives always matched something, so one
			// of the three groups is always defined -- there is no fourth
			// case for a trailing `?? ''` to cover.
			const literal = (match.at(1) ?? match.at(2) ?? match.at(3))!;
			found.push({ line: index + 1, text: literal });
		}
	}
	return found;
}

/**
 * Every quoted string literal in `file`, comments already stripped, one
 * entry per match.
 */
export function quotedStrings(file: string, appRoot: string): QuotedLine[] {
	return quotedStringsInSource(readFileSync(new URL(file, `file://${appRoot}`), 'utf8'));
}

export type Region = 'script' | 'style' | 'markup';

export interface RegionLine {
	line: number;
	text: string;
	region: Region;
}

/**
 * Classifies each already comment-stripped line of a `.svelte` file by which
 * part it belongs to. Comments are stripped first (`withoutComments`), so a
 * `<script>` or `<style>` tag mentioned only inside a doc comment can never
 * flip the tracked region -- the failure mode `styleLines.ts` accepts by
 * checking the raw line first, which this walk does not need to.
 *
 * A `<script>`/`<style>` that opens and closes on the same physical line is
 * not tracked as closing -- the same simplification `styleLines.ts` already
 * makes, on the same grounds: every occurrence in this codebase opens a tag
 * on its own line.
 */
export function regionLines(source: string): RegionLine[] {
	const lines = withoutComments(source);
	const out: RegionLine[] = [];
	let region: Region = 'markup';

	for (const [index, raw] of lines.entries()) {
		if (/<script[^>]*>/.test(raw)) {
			region = 'script';
			continue;
		}
		if (raw.includes('</script>')) {
			region = 'markup';
			continue;
		}
		if (/<style[^>]*>/.test(raw)) {
			region = 'style';
			continue;
		}
		if (raw.includes('</style>')) {
			region = 'markup';
			continue;
		}
		out.push({ line: index + 1, text: raw, region });
	}
	return out;
}

/**
 * `regionLines`, reading `file` from disk relative to `appRoot`.
 */
export function regionLinesInFile(file: string, appRoot: string): RegionLine[] {
	return regionLines(readFileSync(new URL(file, `file://${appRoot}`), 'utf8'));
}

/**
 * The files a copy spec reads that are not a screen: a spec's strings are
 * its own test names, and a fixture's content is hostile test data. The
 * dash and pronoun specs both filter their globs through it.
 */
export const NOT_COPY = /\.(spec|fixture)\.ts$|\.svelte\.spec\.ts$|\/page\.fixture\.ts$/;

function quotedIn(text: string): string[] {
	return text
		.matchAll(QUOTED)
		.map((match) => (match.at(1) ?? match.at(2) ?? match.at(3))!)
		.toArray();
}

/**
 * What a person can read in `file`, one entry per candidate: in a `.ts`
 * module every quoted string; in a component every markup line whole and
 * every quoted string in its `<script>`; never a `<style>` line or a
 * comment.
 */
export function copyCandidates(file: string, source: string): QuotedLine[] {
	if (file.endsWith('.ts')) return quotedStringsInSource(source);
	return regionLines(source).flatMap(({ line, text, region }) => {
		if (region === 'style') return [];
		if (region === 'markup') return [{ line, text }];
		return quotedIn(text).map((quoted) => ({ line, text: quoted }));
	});
}
