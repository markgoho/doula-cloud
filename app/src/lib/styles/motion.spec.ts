import { defined } from '#testing/defined.js';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The motion gate for the design brief -- wayfinder #418.
 *
 * `tokens.css` says "Motion. Enforcement (including prefers-reduced-motion)
 * is #418" and this is that enforcement. The brief fixes three durations
 * (120ms state, 180ms enter, 200ms navigation), one easing curve, and one
 * rule about reduced motion: under `prefers-reduced-motion: reduce`,
 * movement goes and feedback stays. None of that was checkable, and every
 * one of the things it forbids was already in the codebase.
 *
 * Like `tokens.spec.ts`, this parses the source rather than a rendered DOM.
 * A rendered check only sees the components some test happens to mount; a
 * parse sees every file, including the one somebody adds next week.
 *
 * ## The escape hatch
 *
 * A declaration that must break a rule carries `motion:ignore` in a comment
 * attached to it, with the reason -- the same shape as `coverage:ignore` in
 * `api/` and `istanbul ignore` in `app/`. The reason is the point: an unexplained
 * exception is the thing this file exists to prevent.
 */

const SOURCE_ROOT = new URL('../../', import.meta.url).pathname;

/**
 * The three durations and the one curve the brief allows, from `tokens.css`.
 */
const DURATION_TOKENS = new Set(['--motion-state', '--motion-enter', '--motion-nav']);
const EASING_TOKENS = new Set(['--ease-out']);

/*
 * A motion token with no consumer is a promise, not a rule, so each one has
 * to name what will consume it. The assertion runs both ways: an unused
 * token missing from here fails, and a token listed here that has since
 * found a consumer fails too, so this map empties itself rather than rotting
 * into a permanent exemption list.
 */
const AWAITING_A_CONSUMER = new Map([
	['--motion-nav', 'The single per-navigation view transition -- no view transition exists yet.']
]);

/**
 * Properties whose animation is movement, which `reduce` must be able to drop.
 */
const MOVEMENT = /\b(?:transform|translate|scale|rotate|offset-path|all)\b/;

/**
 * Every match of `pattern` replaced by an equal run of spaces. Blanking
 * rather than deleting is the whole trick: every index into the result
 * still points at the same character in the original, so a range found in
 * the stripped text can be looked up in the text that still has its
 * comments.
 */
function blankRanges(raw: string, pattern: RegExp): string {
	let result = '';
	let cursor = 0;
	for (const match of raw.matchAll(pattern)) {
		const start = match.index;
		result += raw.slice(cursor, start) + ' '.repeat(match[0].length);
		cursor = start + match[0].length;
	}
	return result + raw.slice(cursor);
}

function sourceFiles(): string[] {
	const found: string[] = [];
	(function walk(directory: string) {
		for (const entry of readdirSync(directory)) {
			const full = path.join(directory, entry);
			if (statSync(full).isDirectory()) {
				walk(full);
			} else if (entry.endsWith('.svelte') || entry.endsWith('.css')) {
				found.push(full);
			}
		}
	})(SOURCE_ROOT);
	return found.toSorted((left, right) => left.localeCompare(right));
}

// The file list and every file's contents, read once at import rather than
// inside a timed `it`. Before this, `sourceFiles()` and a fresh
// `readFileSync` per file ran again inside several `it` bodies below --
// `declarations()` re-walked and re-read the whole tree on each of its
// three callers, `referenceCount()` did the same once per token it was
// asked about, and two more `it`s walked and read the tree directly -- as
// many as eight full-tree reads charged against Vitest's 5-second
// per-`it` default. Under a quiet machine the scan finishes in well under
// a second; under the full suite's contention for disk and CPU it was
// measured crossing the limit, and passing again on a bare rerun of the
// identical commit (#1211).
const ALL_SOURCE_FILES = sourceFiles();
const FILE_CONTENTS = new Map(
	ALL_SOURCE_FILES.map((filePath) => [filePath, readFileSync(filePath, 'utf8')])
);

/**
 * The character ranges holding CSS: the whole file for a stylesheet, each
 * `<style>` body for a component.
 */
function styleRanges(filePath: string, raw: string): [number, number][] {
	if (filePath.endsWith('.css')) return [[0, raw.length]];
	return raw
		.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)
		.map((match) => {
			const start = (match.index) + match[0].indexOf('>') + 1;
			return [start, start + defined(match[1]).length] as [number, number];
		})
		.toArray();
}

/**
 * Comments replaced by spaces, so brace matching is not fooled by a `{` in
 * prose and every index still lines up with the original text.
 */
function withoutComments(raw: string): string {
	return blankRanges(raw, /\/\*[\s\S]*?\*\//g);
}

/**
 * Markup with `<script>`, `<style>` and HTML comments blanked out, indices
 * preserved. Without this the `<img>` scan matches prose: two route files
 * discuss `<img src>` in a comment explaining why an attachment needs a
 * session cookie, and a talked-about tag is not a rendered one.
 */
function markupOnly(raw: string): string {
	return blankRanges(raw, /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g);
}

function closingBrace(text: string, open: number): number {
	let depth = 0;
	for (let index = open; index < text.length; index++) {
		if (text[index] === '{') depth++;
		else if (text[index] === '}' && --depth === 0) return index;
	}
	return text.length;
}

/**
 * The ranges guarded by `prefers-reduced-motion: no-preference`, which is
 * where movement is allowed to live.
 */
function noPreferenceRanges(blanked: string): [number, number][] {
	return blanked
		.matchAll(/@media[^{]*prefers-reduced-motion:\s*no-preference[^{]*\{/g)
		.map((match) => {
			const open = (match.index) + match[0].length - 1;
			return [open, closingBrace(blanked, open)] as [number, number];
		})
		.toArray();
}

function isWithin(ranges: [number, number][], index: number): boolean {
	return ranges.some(([start, end]) => index >= start && index < end);
}

function commentRanges(raw: string): [number, number][] {
	return raw
		.matchAll(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g)
		.map((match) => [match.index, (match.index) + match[0].length] as [number, number])
		.toArray();
}

/**
 * True when `motion:ignore` appears in the comment attached to whatever sits
 * at `index` -- either directly above it, or above the rule that encloses it.
 *
 * Walking the comment run backwards rather than counting lines is what lets
 * a reason be as long as it needs to be: a fixed two-line window would stop
 * excusing a declaration the moment somebody explained it properly, which is
 * exactly the wrong incentive.
 */
function isExcused(raw: string, index: number): boolean {
	const comments = commentRanges(raw);
	const isInComment = (at: number) => comments.some(([start, end]) => at >= start && at < end);

	const endingAt = (at: number) => comments.find(([, end]) => end === at);
	const isAtBoundary = (at: number) =>
		(at > 0 && '{};'.includes(raw.charAt(at - 1)) && !isInComment(at - 1)) || endingAt(at) !== undefined;

	let cursor = index;
	let hasLeftEnclosingRule = false;
	for (;;) {
		while (cursor > 0 && /\s/.test(raw.charAt(cursor - 1))) cursor--;

		const comment = endingAt(cursor);
		if (comment) {
			if (raw.slice(comment[0], comment[1]).includes('motion:ignore')) return true;
			cursor = comment[0];
			continue;
		}

		// Step out of the rule this declaration sits in, so a comment above
		// the selector excuses the declarations inside it. Once only: a marker
		// two rules up is too far away to be about this line. The `isInComment`
		// guard matters -- a prose semicolon inside the reason would otherwise
		// end the walk in the middle of the very comment being looked for.
		if (!hasLeftEnclosingRule && cursor > 0 && raw.charAt(cursor - 1) === '{') {
			hasLeftEnclosingRule = true;
			cursor--;
			while (cursor > 0 && !isAtBoundary(cursor)) cursor--;
			continue;
		}

		return false;
	}
}

interface Declaration {
	file: string;
	property: string;
	value: string;
	movesSomething: boolean;
	isInNoPreference: boolean;
	isExcused: boolean;
}

function declarations(): Declaration[] {
	return ALL_SOURCE_FILES.flatMap((filePath) => {
		const raw = FILE_CONTENTS.get(filePath)!;
		const blanked = withoutComments(raw);
		const styles = styleRanges(filePath, raw);
		const allowed = noPreferenceRanges(blanked);

		return blanked
			.matchAll(/(transition|animation)(?:-duration|-timing-function)?\s*:\s*([^;{}]+);/g)
			.filter((match) => isWithin(styles, match.index))
			.map((match) => ({
				file: path.relative(SOURCE_ROOT, filePath),
				property: defined(match[1]),
				value: defined(match[2]).replaceAll(/\s+/g, ' ').trim(),
				movesSomething: match[1] === 'animation' || MOVEMENT.test(defined(match[2])),
				isInNoPreference: isWithin(allowed, match.index),
				isExcused: isExcused(raw, match.index)
			}))
			.toArray();
	});
}

/**
 * Every `var(--name)` in a value, plus the value with those `var()` calls
 * blanked out, so a token name can never be mistaken for a literal keyword
 * (`var(--ease-out)` must not read as the raw keyword `ease-out`).
 */
function tokensIn(value: string): { names: string[]; literals: string } {
	const names: string[] = [];
	const literals = value.replaceAll(/var\(\s*(--[\w-]+)\s*[^)]*\)/g, (_, name: string) => {
		names.push(name);
		return 'TOKEN';
	});
	return { names, literals };
}

function referenceCount(token: string, sources: Iterable<string> = FILE_CONTENTS.values()): number {
	// The declaration in `tokens.css` is not a use of the token; only `var()` is.
	// The name must end where the token does, so `--motion-state-slow` is not a
	// use of `--motion-state` (#1421); a `\b` would end it at the hyphen.
	const uses = new RegExp(String.raw`var\(\s*${token}(?![\w-])`, 'g');
	return [...sources].reduce((total, source) => total + source.matchAll(uses).toArray().length, 0);
}

// Every declaration, and every token's reference count, computed once here
// rather than inside each `it` that used to call `declarations()` or
// `referenceCount()` on its own.
const ALL_DECLARATIONS = declarations();
const TOKEN_REFERENCE_COUNTS = new Map(
	[...DURATION_TOKENS, ...EASING_TOKENS].map((token) => [token, referenceCount(token)])
);

function describeOffender(declaration: Declaration): string {
	return `${declaration.file}: ${declaration.property}: ${declaration.value}`;
}

describe('motion is spent only on the brief’s durations and curve', () => {
	it('never writes a raw duration or easing keyword into a transition or animation', () => {
		const offenders = ALL_DECLARATIONS
			.filter((declaration) => !declaration.isExcused)
			.filter((declaration) => {
				const { literals } = tokensIn(declaration.value);
				const hasRawTime = /(?<![\w.-])\d*\.?\d+\s*m?s(?![\w-])/.test(literals);
				const hasRawEasing =
					/\b(?:ease(?:-in)?(?:-out)?|linear|step-(?:start|end))\b|steps\(|cubic-bezier\(/.test(
						literals
					);
				return hasRawTime || hasRawEasing;
			})
			.map((declaration) => describeOffender(declaration));

		expect(offenders).toEqual([]);
	});

	it('references only the three duration tokens and the one easing token', () => {
		const offenders = ALL_DECLARATIONS.flatMap((declaration) =>
			tokensIn(declaration.value)
				.names.filter((name) => name.startsWith('--motion') || name.startsWith('--ease'))
				.filter((name) => !DURATION_TOKENS.has(name) && !EASING_TOKENS.has(name))
				.map((name) => `${declaration.file}: ${name}`)
		);

		expect(offenders).toEqual([]);
	});
});

describe('movement can always be switched off', () => {
	it('animates a transform only inside a prefers-reduced-motion: no-preference block', () => {
		const offenders = ALL_DECLARATIONS
			.filter((declaration) => declaration.movesSomething)
			.filter((declaration) => !declaration.isInNoPreference && !declaration.isExcused)
			.map((declaration) => describeOffender(declaration));

		expect(offenders).toEqual([]);
	});

	it('justifies every @keyframes, because a keyframe animation moves without being asked', () => {
		const offenders = ALL_SOURCE_FILES.flatMap((filePath) => {
			const raw = FILE_CONTENTS.get(filePath)!;
			const styles = styleRanges(filePath, raw);
			return withoutComments(raw)
				.matchAll(/@keyframes\s+([\w-]+)/g)
				.filter((match) => isWithin(styles, match.index))
				.filter((match) => !isExcused(raw, match.index))
				.map((match) => `${path.relative(SOURCE_ROOT, filePath)}: @keyframes ${match[1]}`)
				.toArray();
		});

		expect(offenders).toEqual([]);
	});
});

describe('the motion tokens are honest about who uses them', () => {
	it('counts a token only for its own uses, not for a longer name it starts', () => {
		const sources = [
			'a { transition: color var(--motion-state); }',
			'b { transition: color var( --motion-state, 120ms); }',
			'c { transition: color var(--motion-state-slow); }'
		];
		expect(referenceCount('--motion-state', sources)).toBe(2);
		expect(referenceCount('--motion-state-slow', sources)).toBe(1);
	});

	it('names a future consumer for every token nothing uses yet', () => {
		const unused = [...DURATION_TOKENS, ...EASING_TOKENS].filter(
			(token) => TOKEN_REFERENCE_COUNTS.get(token) === 0
		);
		expect(unused.filter((token) => !AWAITING_A_CONSUMER.has(token))).toEqual([]);
	});

	it('empties the waiting list once a token finds a consumer', () => {
		const adopted = AWAITING_A_CONSUMER.keys()
			.filter((token) => (TOKEN_REFERENCE_COUNTS.get(token) ?? 0) > 0)
			.toArray();
		expect(adopted).toEqual([]);
	});

	it('spends --motion-nav on at most one view transition, as the brief allows exactly one', () => {
		expect(TOKEN_REFERENCE_COUNTS.get('--motion-nav')).toBeLessThanOrEqual(1);
	});
});

describe('nothing shifts when an image arrives', () => {
	it('gives every img an intrinsic width and height', () => {
		const components = ALL_SOURCE_FILES.filter((filePath) => filePath.endsWith('.svelte'));
		const offenders = components.flatMap((filePath) => {
			const raw = FILE_CONTENTS.get(filePath)!;
			return markupOnly(raw)
				.matchAll(/<img\b[\s\S]{0,600}?\/?>/g)
				.filter((match) => !(/\bwidth[=\s]/.test(match[0]) && /\bheight[=\s]/.test(match[0])))
				.filter((match) => !isExcused(raw, match.index))
				.map(() => `${path.relative(SOURCE_ROOT, filePath)}: <img> without width/height`)
				.toArray();
		});

		expect(offenders).toEqual([]);
	});
});
