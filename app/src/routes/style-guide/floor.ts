import { defined } from '#testing/defined.js';
/*
 * The floor check's own instrument (#564), pulled apart from
 * `floor.svelte.spec.ts` the same way `continuum.ts` is pulled apart from
 * `continuum.svelte.spec.ts`: discovery and the DOM-touching helpers here,
 * the `describe`/`it` blocks and the criteria registry there. GLOSSARY.md
 * defines a content floor as a fixed point discovered from the content and
 * never chosen from a set; this module is what turns that sentence into an
 * assertion.
 *
 * Discovery reads the RAW SOURCE TEXT of every component (a Vite `?raw`
 * glob, not `import.meta.glob`'s default lazy-module form), so nothing
 * here imports or executes a component -- which is what keeps this file
 * safe to import from a plain `.spec.ts` without repeating #527's coverage
 * regression (see `continuum.ts`'s own note on that). `styleLines`
 * (`layout.usage.spec.ts`'s own tool) does the actual scanning, so a
 * `@container` mentioned in a markup comment -- DataTable.svelte carries
 * exactly one -- is never mistaken for a rule.
 */
import {
	CONFORMANCE_COMMITMENT,
	findBlockSpill,
	findInlineSpill,
	openDisclosures,
	type BoxSpill
} from './continuum.js';
import { styleLines } from '#lib/styles/styleLines.js';

// No `layout:ignore`-style marker applies here, so this sentinel -- which
// nothing can contain -- makes `styleLines` return every style line
// unfiltered, the same trick `layout.usage.spec.ts` uses for its own
// unconditional rules.
const NO_MARKER = String.fromCodePoint(0);

const CONTAINER_MIN_WIDTH = /@container\s*([\w-]+)?\s*\(min-width:\s*([\d.]+)rem\)/;

export interface Condition {
	/**
	Path as the glob keys it, e.g. `../../lib/components/organisms/DataTable.svelte`.
	*/
	readonly file: string;
	/**
	1-based occurrence of a `@container (min-width: …)` rule within `file`.
	*/
	readonly index: number;
	/**
	`${file}#${index}` -- stable across edits elsewhere in the file, never a width.
	*/
	readonly key: string;
	/**
	1-based source line, for a failure message only -- never part of `key`.
	*/
	readonly line: number;
	readonly containerName: string | undefined;
	readonly floorRem: number;
	readonly raw: string;
	/**
	 * The first class selector inside the rule's own block, e.g. `.body`
	 * for `QuestionPage`'s condition, `.rail` for `StepRail`'s. Two
	 * conditions can share both a literal AND a rendered frame -- `StepRail`
	 * renders inside `QuestionPage`, and both measure to 67.5rem (#564) --
	 * so `forceLive` needs more than the condition text and a scope class to
	 * tell them apart.
	 */
	readonly hint: string | undefined;
}

const CLASS_SELECTOR = /\.[a-zA-Z][\w-]*/;

/*
 * The first class selector in the lines that follow `from`, inside the
 * condition's own block -- good enough to disambiguate, since it is only
 * ever compared against a compiled rule already matched on the condition
 * text and a scope class.
 */
function findHint(lines: ReturnType<typeof styleLines>, from: number): string | undefined {
	for (const { text } of lines.slice(from)) {
		const selector = CLASS_SELECTOR.exec(text);
		if (selector) return selector[0];
	}
	return undefined;
}

// Any `@container` rule at all, matched before the stricter shape below --
// this is what lets `findMalformedConditions` see a rule the strict regex
// missed, rather than the rule silently not existing as far as discovery
// is concerned.
const ANY_CONTAINER = /@container\b/;

export interface Malformed {
	readonly file: string;
	readonly line: number;
	readonly raw: string;
}

interface Scanned {
	readonly conditions: Condition[];
	readonly malformed: Malformed[];
}

function scanFile(file: string, source: string): Scanned {
	const lines = styleLines(source, NO_MARKER, 'svelte');
	const conditions: Condition[] = [];
	const malformed: Malformed[] = [];
	let index = 0;
	for (const [lineIndex, { line, text }] of lines.entries()) {
		if (!ANY_CONTAINER.test(text)) continue;
		const match = CONTAINER_MIN_WIDTH.exec(text);
		if (!match) {
			malformed.push({ file, line, raw: text.trim() });
			continue;
		}
		index += 1;
		conditions.push({
			file,
			index,
			key: `${file}#${index}`,
			line,
			containerName: match[1],
			floorRem: Number(match[2]),
			raw: text.trim(),
			hint: findHint(lines, lineIndex + 1)
		});
	}
	return { conditions, malformed };
}

function sortedFiles(sources: Record<string, string>): string[] {
	return Object.keys(sources).toSorted((a, b) => a.localeCompare(b));
}

/*
 * Every `@container (min-width: …rem)` rule in the given sources, in file
 * order. Takes raw source text rather than a glob pattern so it can be
 * unit-tested against a literal string (`floor.spec.ts`) without touching
 * the filesystem or Vite at all.
 */
export function findConditions(sources: Record<string, string>): Condition[] {
	return sortedFiles(sources).flatMap((file) => scanFile(file, defined(sources[file])).conditions);
}

/*
 * Every `@container` rule that is NOT `(min-width: …rem)` -- a `px`
 * literal, `min-inline-size`, a `max-width`, a second condition joined
 * with `and`. `findConditions`'s own regex simply does not match these,
 * which would otherwise make a condition written in any other shape
 * invisible to discovery rather than caught by it -- the exact silent
 * exemption ADR-0025's fixture rule warns about, moved from "a component
 * with no fixture" to "a condition with no shape this check recognizes."
 * Decision #3 (#564) is that a floor stays a `rem` literal, so this list
 * failing empty is that decision enforced, not merely documented.
 */
export function findMalformedConditions(sources: Record<string, string>): Malformed[] {
	return sortedFiles(sources).flatMap((file) => scanFile(file, defined(sources[file])).malformed);
}

export function remToPx(rem: number): number {
	return rem * 16;
}

export function atWidth(frame: HTMLElement, px: number): void {
	frame.style.inlineSize = `${px}px`;
	void frame.offsetWidth;
}

/*
 * The element under `frame` that declares the condition's named container,
 * or undefined for an unnamed condition or one the frame itself answers.
 */
export function conditionContainer(
	frame: HTMLElement,
	condition: Condition
): HTMLElement | undefined {
	const { containerName } = condition;
	if (containerName === undefined) return undefined;
	return [...frame.querySelectorAll<HTMLElement>('*')].find((element) =>
		getComputedStyle(element).containerName.split(' ').includes(containerName)
	);
}

// A computed padding is always a px length.
function padding(value: string): number {
	return Number(value.replace('px', ''));
}

function contentInlineSize(container: HTMLElement): number {
	const style = getComputedStyle(container);
	return (
		container.clientWidth - padding(style.paddingInlineStart) - padding(style.paddingInlineEnd)
	);
}

/*
 * Sizes the frame so the condition's own container has `px` of CONTENT box,
 * and returns the frame's width (#1851). A container query reads the content
 * box of the element that declares the container, so a container with its
 * own padding -- the Staff bar's header carries the page gutter -- turns its
 * wide tree on when the room INSIDE that padding reaches the floor. A frame
 * set to the floor gave the header that much border box, which is the bar
 * one gutter pair narrower than any the app renders with the wide tree on:
 * the nav got 866px where the app gives it 912px. The frame-width overflow
 * read could not see the difference, because what spilled landed in the
 * header's own padding; the box criterion can.
 *
 * The gutter is sized against its own container, so one correction can move
 * it again; a few turns settle it. An unnamed condition, or a container the
 * frame is itself, keeps the frame at `px`. A route's container sits inside
 * the route's own page gutters (#1945), which this closes the same way.
 * How close is close enough is the caller's `tolerance`, for the reason
 * the measurements below give for taking none of their own.
 */
export function atConditionWidth(
	frame: HTMLElement,
	condition: Condition,
	px: number,
	tolerance: number
): number {
	atWidth(frame, px);
	const container = conditionContainer(frame, condition);
	if (!container) return px;
	let width = px;
	for (let turn = 0; turn < 5; turn += 1) {
		const shortfall = px - contentInlineSize(container);
		if (Math.abs(shortfall) <= tolerance) break;
		width += shortfall;
		atWidth(frame, width);
	}
	return width;
}

/*
 * The table-fit criterion (#1945): does every `<table>` inside the
 * container fit it at its own natural width -- `max-content`, which the
 * cells' `--measure` cap still bounds -- so no cell is narrowed past its
 * one line by the room the table was given? Measured by asking each
 * table for that width and reading it back, then restoring its own
 * inline size. A table that is narrowed wraps its words at spaces, and
 * the overflow criterion never sees that, because a wrapped table
 * overflows nothing. The table is shown while it is measured: a floor
 * just above `DataTable`'s own probes below it, where the component's
 * rule still hides the table, and a hidden table has no width at all.
 *
 * One column is not asked for its one line (#1981): a row's own controls,
 * the cells `DataTable` marks `actions`. They are this repo's buttons and
 * links, laid out as inline flow, and they wrap onto a second line by
 * design -- the Staff roster's five controls already did inside the
 * `--measure` cap, so counting them at max-content made the cap a floor.
 * Each such cell is held to its widest single control while the table is
 * measured: no control is squeezed below its own label, and the row of
 * them may wrap.
 *
 * Nor is the column `DataTable` marks `wraps` (#2091): a Practice's own
 * prose beside the facts, which takes the width they leave and wraps
 * there by design. Counting its longest line made a two-sentence note
 * decide the table's floor. It is held at its minimum while the table is
 * measured: its longest word, the narrowest it goes without breaking one,
 * so the floor is the fact columns at their one line beside it.
 */
export interface TableFitMeasurement {
	readonly given: number;
	readonly needed: readonly number[];
}

// A control's own width, not the width a column stack stretches it to: a
// `<select>` fills its field, and its own is its longest option.
function ownWidth(control: HTMLElement): number {
	const { inlineSize } = control.style;
	control.style.inlineSize = 'max-content';
	const width = control.getBoundingClientRect().width;
	control.style.inlineSize = inlineSize;
	return width;
}

export function measureTableFit(container: HTMLElement): TableFitMeasurement {
	const needed = [...container.querySelectorAll<HTMLElement>('table')].map((table) => {
		const { display, inlineSize } = table.style;
		table.style.display = 'table';
		table.style.inlineSize = 'max-content';
		const actions = [...table.querySelectorAll<HTMLElement>(':scope > * > tr > .actions')];
		const widestControl = Math.max(
			0,
			...actions.flatMap((cell) => [...cell.querySelectorAll<HTMLElement>('button, a, select')].map((control) => ownWidth(control)))
		);
		const held = actions.map((cell) => [cell, cell.style.inlineSize] as const);
		for (const [cell] of held) cell.style.inlineSize = `${widestControl}px`;
		// A zero width resolves the column to its min-content, which
		// `normal` makes the longest word rather than one character.
		const wrapping = [...table.querySelectorAll<HTMLElement>(':scope > * > tr > .wraps')].map(
			(cell) => [cell, cell.style.inlineSize, cell.style.overflowWrap] as const
		);
		for (const [cell] of wrapping) {
			cell.style.inlineSize = '0';
			cell.style.overflowWrap = 'normal';
		}
		const width = table.getBoundingClientRect().width;
		for (const [cell, size] of held) cell.style.inlineSize = size;
		for (const [cell, size, wrap] of wrapping) {
			cell.style.inlineSize = size;
			cell.style.overflowWrap = wrap;
		}
		table.style.display = display;
		table.style.inlineSize = inlineSize;
		return Math.ceil(width);
	});
	return { given: contentInlineSize(container), needed };
}

// A container with no table fails: it is the wrong container, not one that fits.
export function isTableFitAcceptable(measurement: TableFitMeasurement, tolerance: number): boolean {
	return (
		measurement.needed.length > 0 &&
		measurement.needed.every((width) => width - measurement.given <= tolerance)
	);
}

export function tableFitReport(name: string, measurement: TableFitMeasurement): string {
	const found =
		measurement.needed.length === 0
			? 'it holds no table'
			: `its tables need ${measurement.needed.join('px, ')}px`;
	return `${name}: given ${measurement.given}px, ${found} (table-fit criterion).`;
}

/*
 * Every discovered `(min-width: …rem)` condition whose literal resolves
 * BELOW `CONFORMANCE_COMMITMENT` (320px, ADR-0024) -- a floor that fires
 * across the whole continuum this repo verifies has no narrow branch left
 * to switch FROM, which is exactly GLOSSARY.md's failure sentence: "one
 * configuration at every available space and no content floor to switch
 * on." A number this low is not evidence of a narrow floor; it is
 * evidence the criterion used to measure it was wrong (#564's own
 * CheckAnswers row, first measured under the overflow criterion, which
 * cannot see this component's true constraint at all). Kept separate
 * from `findMalformedConditions`, whose own conditions never reached a
 * number to judge in the first place -- this one did, and the number is
 * itself the defect.
 */
export function findConditionsBelowConformance(sources: Record<string, string>): Malformed[] {
	return findConditions(sources)
		.filter((condition) => remToPx(condition.floorRem) < CONFORMANCE_COMMITMENT)
		.map((condition) => ({
			file: condition.file,
			line: condition.line,
			raw: `${condition.raw} — resolves to ${remToPx(condition.floorRem)}px, below the ${CONFORMANCE_COMMITMENT}px conformance commitment`
		}));
}

/*
 * Forces a discovered `@container` rule permanently live, so its wide
 * configuration can be inspected at a width the rule itself would not
 * have chosen. `conditionText` has no setter in this engine (verified
 * against Chromium: `CSSConditionRule` throws `... has only a getter`),
 * and rewriting the existing rule in place through `deleteRule` /
 * `insertRule` was tried and abandoned: Chromium accepts the mutation --
 * `conditionText` reads back `(min-width: 0px)` -- but does not
 * re-evaluate the container against elements already on the page, so an
 * UNNAMED condition (`QuestionPage`, `CheckAnswers`'s rail query,
 * `OverviewHub`, `RecordDetail`, `StepRail`) silently keeps its old,
 * un-forced behavior while a NAMED one (`data-table`, `staff-top-bar`,
 * `portal-top-bar`) happened to work, for reasons that were not chased
 * further once a reliable alternative was found.
 *
 * The alternative: APPEND a new rule with the same declarations rather
 * than rewrite the old one. `(min-width: 0px)` always matches, so the new
 * rule's declarations apply at every width regardless of what the
 * original condition decides, and re-opening `@layer components` in a
 * second stylesheet adds to the SAME layer rather than a new one -- CSS
 * layers are cumulative by name, so this still cascades exactly where the
 * original rule would have. The original is left untouched, and the
 * appended stylesheet is never removed either -- it outlives the test
 * that forced it, into any later test in the same file that happens to
 * mount the same component again. Harmless in practice: a forced rule
 * only ever repeats the SAME declarations the real one would already
 * apply once its own condition is met, so a stale forced copy changes
 * nothing about what a later test measures.
 *
 * `scopes` are candidate Svelte scope classes (`svelte-xxxxxx`), most
 * likely first, read off the rendered demo (`scopeClasses`). They
 * disambiguate two conditions that happen to share a literal --
 * `QuestionPage` and `CheckAnswers` both measure to 67.5rem (#564) --
 * because every style-guide demo's compiled CSS is present in the
 * document at once (the eager glob `floor.svelte.spec.ts` shares with
 * `continuum.svelte.spec.ts`), so a plain text match on the condition
 * alone can silently grab the wrong component's rule. Each candidate is
 * tried in turn rather than trusting the first: a demo page's own chrome
 * (`check-answers/+page.svelte`'s wide-column toggle) or a repeated child
 * component can out-count the Template actually under test, so "most
 * common under the frame" is a good first guess and not a proof.
 */
function isRuleMatch(rule: CSSRule, condition: Condition, scope: string): rule is CSSContainerRule {
	return (
		rule instanceof CSSContainerRule &&
		rule.cssText.includes(condition.raw) &&
		rule.cssText.includes(scope) &&
		(!condition.hint || rule.cssText.includes(condition.hint))
	);
}

function findInRules(
	rules: CSSRuleList,
	condition: Condition,
	scope: string
): CSSContainerRule | undefined {
	for (const rule of rules) {
		if (isRuleMatch(rule, condition, scope)) return rule;
		if ('cssRules' in rule) {
			const nested = findInRules((rule as CSSGroupingRule).cssRules, condition, scope);
			if (nested) return nested;
		}
	}
	return undefined;
}

function findInDocument(condition: Condition, scope: string): CSSContainerRule | undefined {
	for (const sheet of document.styleSheets) {
		let rules: CSSRuleList;
		try {
			rules = sheet.cssRules;
		} catch {
			continue;
		}
		const found = findInRules(rules, condition, scope);
		if (found) return found;
	}
	return undefined;
}

export function forceLive(condition: Condition, scopes: readonly string[]): void {
	for (const scope of scopes) {
		const rule = findInDocument(condition, scope);
		if (!rule) continue;
		const forced = rule.cssText.replace(/\(min-width:\s*[^)]+\)/, '(min-width: 0px)');
		const style = document.createElement('style');
		style.textContent = `@layer components {\n${forced}\n}`;
		document.head.append(style);
		return;
	}
	throw new Error(
		`could not find the @container rule for ${condition.key} ("${condition.raw}") under any of [${scopes.join(', ')}]`
	);
}

/*
 * The Svelte scope class Vite compiles onto every element a component's
 * own `<style>` targets -- `svelte-xxxxxx`. `forceLive` needs it to tell
 * two conditions with the same literal apart (`QuestionPage` and
 * `CheckAnswers` both measure to 67.5rem).
 *
 * The MOST COMMON scope class under `root`, not the first: a style-guide
 * demo page wraps the Template or organism under test in a little of its
 * own chrome (`check-answers/+page.svelte`'s "Show wide column" toggle),
 * which carries the DEMO page's own scope and would otherwise be the
 * first match found in document order -- the wrong component entirely.
 * The component actually under test contributes far more elements than a
 * couple of demo controls, so its scope wins the count.
 */
export function scopeClasses(root: Element): string[] {
	const counts = new Map<string, number>();
	for (const element of root.querySelectorAll('[class*="svelte-"]')) {
		const match = /svelte-[a-z0-9]+/.exec(element.getAttribute('class') ?? '');
		if (!match) continue;
		counts.set(match[0], (counts.get(match[0]) ?? 0) + 1);
	}
	return [...counts].toSorted(([, a], [, b]) => b - a).map(([scope]) => scope);
}

/*
 * Measurements and their report strings, one pair per criterion, modeled
 * on `continuum.ts`'s own `Break`/`overflowReport` pair: a plain data
 * object carries the numbers a verdict was reached from, and a report
 * function turns it into a sentence a CI log can be read from directly.
 * Before this, a failure said only "sufficient at the floor: expected
 * false to be true" -- true on a laptop and false on CI's Linux runner,
 * for reasons neither number was ever printed to diagnose. `TOLERANCE`
 * is deliberately not imported here: these functions report what was
 * measured, and the tolerance a caller judges it against is the caller's
 * decision, not this module's.
 */

/*
 * `spill` is the block criterion (#1573), read in the same measurement:
 * a box that holds its content inside the inline size it was given but
 * lets it draw out of its own height. The wide tree of a top bar is only
 * ever mounted above the continuum sweep's ceiling, here, so this is the
 * one instrument that can see a Practice name spilling out of it there.
 * `inlineSpill` is the same criterion across (#1851): a box narrower than
 * what it holds -- the Staff bar's nav links, each shrunk below its name.
 */
export interface OverflowMeasurement {
	readonly given: number;
	readonly needed: number;
	readonly spill?: BoxSpill;
	readonly inlineSpill?: BoxSpill;
}

/*
 * ## It looks inside a closed disclosure (#1124)
 *
 * A closed `<details>` contributes nothing but its `<summary>` to any
 * ancestor's scroll size, so a plain `scrollWidth` read reports the width the
 * frame was given for content that may need any width at all. The paragraph
 * below says what that does and does not mean for the other criteria, which
 * is narrower than it sounds. `sweep` (`continuum.ts`) closed that hole on
 * #710 and this measurement was deliberately left open: no condition the
 * floor check has discovered sits behind a disclosure today, so the gap was
 * latent rather than live, and #710 declined to change what a green check
 * measures for a gap nothing was hitting.
 *
 * Latent is still blind. The day a component declares a content floor for a
 * tree inside a disclosure, sufficiency passes because an empty box
 * overflows nothing, and minimality fails to fail -- which reads as the
 * floor being wrong rather than as the instrument being unable to see, and
 * a gate that cannot see a region is worth nothing.
 *
 * This measurement and no other, and that is a measured fact rather than a
 * scoping choice. A closed disclosure's descendants still report their own
 * geometry in this engine -- measured on #1124, `measureWrap`'s line counts
 * and the single-row criterion's element tops read the SAME numbers closed
 * as open -- while the disclosure itself contributes nothing to any
 * ancestor's `scrollWidth`. So the overflow criterion is the only one of the
 * four that was blind, and the other three need no open/undo pair. That is
 * asserted rather than merely written down: `floor.svelte.spec.ts`'s
 * disclosure block reads each of those two criteria closed and open and
 * expects the pair to agree, so the day this engine changes its mind about a
 * closed `<details>` the claim fails instead of quietly going stale.
 *
 * The limit that would change that, named because it is a limit rather than
 * an oversight: a component that hides its own closed content with a plain
 * `display: none` (`DataTable`'s `details:not([open]) > .frame` rule does
 * exactly this) takes the geometry away from every criterion, not just this
 * one. No component with a non-overflow criterion does that today, and
 * since #1126 no subject this check MOUNTS is closed by the time a criterion
 * reads it anyway -- `mountInFrame` reveals every disclosure before handing
 * the frame over. The limit stands for a frame measured without that
 * preparation, which is what the hand-built subjects in this check's own
 * spec are.
 *
 * `openDisclosures` is imported rather than re-queried here: one artifact is
 * enforced by there being one function (#570), and that function's own
 * comment named this ticket as the second caller before the second caller
 * existed. Its guarantees come with it -- only disclosures that were CLOSED
 * are touched, and the undo runs inside the same task so no `ontoggle`
 * handler ever sees `open`. That is why this measurement can never be what
 * reaches content a disclosure LOADS on open: `revealDisclosures`
 * (`continuum.ts`) does that in preparation, and every subject this check
 * measures arrives through `mountInFrame`, which calls it (#1126). By the
 * time this runs there is usually nothing left closed to open at all.
 */
export function measureOverflow(frame: HTMLElement, given: number): OverflowMeasurement {
	const close = openDisclosures(frame);
	try {
		return {
			given,
			needed: frame.scrollWidth,
			spill: findBlockSpill(frame),
			inlineSpill: findInlineSpill(frame)
		};
	} finally {
		close();
	}
}

export function overflowFloorReport(name: string, measurement: OverflowMeasurement): string {
	const { spill, inlineSpill } = measurement;
	const inlineClause = inlineSpill
		? `, and its ${inlineSpill.element} needed ${inlineSpill.needed}px of width inside ${inlineSpill.given}px`
		: '';
	const blockClause = spill
		? `, and its ${spill.element} needed ${spill.needed}px of height inside ${spill.given}px`
		: '';
	return `${name}: given ${measurement.given}px, needed ${measurement.needed}px${inlineClause}${blockClause} (overflow criterion).`;
}

export interface CapMeasurement {
	readonly given: number;
	readonly capLabel: string;
	readonly capPx: number;
	readonly reachedPx: number;
}

export function measureCap(
	given: number,
	capLabel: string,
	target: Element,
	probe: Element
): CapMeasurement {
	return {
		given,
		capLabel,
		capPx: probe.getBoundingClientRect().width,
		reachedPx: target.getBoundingClientRect().width
	};
}

export function capFloorReport(name: string, measurement: CapMeasurement): string {
	return (
		`${name}: given ${measurement.given}px, ${measurement.capLabel} is ` +
		`${measurement.capPx.toFixed(1)}px, the column reached ${measurement.reachedPx.toFixed(1)}px ` +
		'(measure criterion).'
	);
}

export interface WrapMeasurement {
	readonly given: number;
	readonly wrapped: readonly string[];
}

/*
 * Identifies which cell wrapped, by selector and its own text (trimmed to
 * 40 characters -- long enough to tell a label from an action, short
 * enough that a pasted URL or a long value never dominates the message).
 * `lineCount` is `floor.svelte.spec.ts`'s own (`Range#getClientRects`,
 * immune to a CSS Grid row stretching a cell to match a wrapping
 * sibling), passed in rather than duplicated here.
 */
function wrappedElements(
	frame: HTMLElement,
	selector: string,
	lineCount: (element: Element) => number
): string[] {
	const wrapped: string[] = [];
	for (const element of frame.querySelectorAll(selector)) {
		const lines = lineCount(element);
		if (lines <= 1) continue;
		const text = element.textContent.trim().slice(0, 40);
		wrapped.push(`${selector} "${text}" (${lines} lines)`);
	}
	return wrapped;
}

export function measureWrap(
	frame: HTMLElement,
	given: number,
	selectors: readonly string[],
	lineCount: (element: Element) => number
): WrapMeasurement {
	const wrapped = selectors.flatMap((selector) => wrappedElements(frame, selector, lineCount));
	return { given, wrapped };
}

export function wrapFloorReport(name: string, measurement: WrapMeasurement): string {
	return measurement.wrapped.length === 0
		? `${name}: given ${measurement.given}px, nothing wrapped (no-wrap criterion).`
		: `${name}: given ${measurement.given}px, wrapped — ${measurement.wrapped.join('; ')} (no-wrap criterion).`;
}
