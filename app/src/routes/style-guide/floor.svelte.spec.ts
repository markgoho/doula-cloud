/*
 * The floor check (#564): for every `@container (min-width: …)` condition
 * under `src/lib/components`, asserts that its literal is a fixed point --
 * GLOSSARY.md's Content floor entry -- rather than a value chosen with a
 * margin or copied from a neighbor.
 *
 *   Sufficiency: forced permanently live (`floor.ts`'s `forceLive`), the
 *   wide configuration is acceptable, by the condition's own criterion,
 *   at the floor width. Runs in EVERY environment -- this is the safety
 *   property: a floor that hands real content less room than it promised
 *   is a broken layout wherever it renders, and nothing about which
 *   rasterizer is running changes that.
 *
 *   Minimality: the same wide configuration is NOT acceptable a step
 *   further down -- 5% of the floor, never less than `2 * RESOLUTION`.
 *   The depth is the one compromise in this file and carries its own
 *   reasoning where it is computed below: a floor is sufficient in every
 *   environment and minimal in one, and where those two environments
 *   disagree by more than the probe depth, no literal satisfies both.
 *   Measured at 8px on OverviewHub and again on RecordDetail. Runs ONLY
 *   in the canonical environment
 *   (`continuum.ts`'s `isCanonicalEnvironment`), and says so in its own
 *   test name everywhere else, as `it.skip` rather than a silent pass.
 *   "The smallest space this still fits in" turned out not to be
 *   portable (#564): the same font bytes rasterize to different glyph
 *   widths on CI's Linux/FreeType than on a contributor's own macOS/
 *   CoreText, so a floor minimal on one machine can read as short --
 *   still `overflowReport`'s "one configuration at every available
 *   space" -- on the other, and no single number satisfies minimality on
 *   both. Sufficiency has no such problem, because "enough room
 *   everywhere" only ever gets harder to satisfy as more environments are
 *   added, never contradictory between two of them.
 *
 * Conditions are discovered from source (`floor.ts`'s `findConditions`),
 * not listed by hand, so a tenth `@container` joining the codebase with no
 * entry in `CRITERIA` below fails loudly rather than going unchecked.
 * Rendering reuses the drag surface's own demo registry -- the same
 * `pageModules` glob and `toDemos` `continuum.svelte.spec.ts` uses -- so
 * this is the second half of one artifact, not a private instrument built
 * beside it (GLOSSARY.md).
 *
 * The burden of proof inverted (#564, after #520's own reading of Every
 * Layout on container queries as "circuit breakers... I'd sooner not have
 * them anywhere I know they're not needed"): a `@container` condition is
 * an authored threshold, the opposite of the intrinsic mechanisms this
 * repo otherwise reaches for, so existing at all now needs its own
 * justification, not just a criterion. `OverviewHub`, `RecordDetail`,
 * `QuestionPage` and `CheckAnswers`'s rail split all lost their queries to
 * `sidebar-l` (Every Layout's own Sidebar), and `CheckAnswers`'s row to
 * content-derived flexbox. Nine conditions are four, and each survivor
 * picks WHICH DOM TREE renders rather than how one tree arranges itself,
 * which is the one job no intrinsic mechanism can do: CSS rearranges a
 * tree, it does not swap one.
 *
 * A second kind is admitted (#1632): a query that picks WHICH TYPE STEP a
 * tree's text is set in, between two steps of the closed scale (#417).
 * The scale has no fluid step between them, a component may not author a
 * `clamp()` (`tokens.usage.spec.ts`), and nothing intrinsic reads a
 * column's width into a choice between two tokens -- so this is a second
 * job only a query can do. It has no member now: `OverviewHub`'s title was
 * its one, and went to the page `Heading` every Template draws, so a hub's
 * <h1> is no larger than any other screen's. A member would be judged by
 * the same criteria as a tree swap and carry its own justification.
 *
 * A third kind is admitted (#2145): a query that picks WHICH WIDTH one
 * element takes, its column's or its own -- `Button` and `Link`'s start
 * button, full width in a narrow column (GOV.UK's narrow Button). Nothing
 * intrinsic picks between the two: Switcher arithmetic on
 * `min-inline-size` leaves an explicit minimum in the wide case, which
 * replaces a flex item's own (#1851), and `calc-size()` is Chromium's
 * alone. Both members are judged by `measure`, at the reading measure.
 *
 * `StepRail` was the exception that proved the rule, in `UNDERIVABLE`
 * below rather than here. It is not any more: #585 replaced its query
 * with a `<details>` the reader opens, so it authors no condition at all
 * and `UNDERIVABLE` is empty.
 *
 * Every surviving entry in `CRITERIA` below carries a `justification`, and
 * `has a justification for existing at all` (below) is what enforces
 * that a tenth condition cannot join without writing one down.
 */
import { describe, expect, it } from 'vitest';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { atomPages, moleculePages, organismPages, templatePages, toSlug } from './components.js';
import {
	afterQueuedToggles,
	barMarkup,
	CONFORMANCE_COMMITMENT,
	frameHolding,
	frameHoldingLoadingLedger,
	isCanonicalEnvironment,
	ledgerMarkup,
	mountInFrame,
	OVERFLOWING,
	RESOLUTION,
	revealDisclosures,
	rowMarkup,
	TOLERANCE
} from './continuum.js';
import { toDemos, type PageModule } from './drag-surface/dragSurface.js';
import {
	atConditionWidth,
	atWidth,
	capFloorReport,
	findConditions,
	findConditionsBelowConformance,
	findMalformedConditions,
	forceLive,
	isTableFitAcceptable,
	measureCap,
	measureOverflow,
	measureTableFit,
	measureWrap,
	overflowFloorReport,
	remToPx,
	scopeClasses,
	tableFitReport,
	wrapFloorReport,
	type CapMeasurement,
	type Condition,
	type OverflowMeasurement,
	type WrapMeasurement
} from './floor.js';

const sources = import.meta.glob('../../lib/components/**/*.svelte', {
	eager: true,
	query: '?raw',
	import: 'default'
}) as Record<string, string>;

const conditions = findConditions(sources);

/*
 * The instruments, kept in full even where no condition currently uses
 * one -- the mechanism is what found every one of #564's own findings,
 * not the particular set of conditions surviving today:
 *
 *   `overflow`     does the rendered content need more room than it is
 *                  given, with emergency wrapping neutralized
 *   `measure`      does a column -- the primary one beside a rail, or a
 *                  hub title's own -- reach its cap, `--form-max` or
 *                  `--measure`
 *   `no-wrap`      does a short, author-controlled string -- a label, an
 *                  action's name -- wrap onto more than one line. A value
 *                  is a Practice's own data of arbitrary length and is
 *                  deliberately excluded: wrapping IT is correct
 *   `single-row`   do a row's items share one row, or has the row wrapped
 *                  onto a second. Distinct from `no-wrap`, which asks
 *                  whether ONE element's text broke: a cluster of chips
 *                  can sit on two rows with no chip wrapping inside
 *                  itself, and `lineCount`'s Range rects cannot tell the
 *                  two apart because separate chips produce separate
 *                  rects on the same line
 * There was a fourth kind, `coupled` -- this condition shares its host
 * Template's ancestor container and has no content-driven floor of its
 * own, so it must fire at exactly the width its host does. It is deleted
 * (#585). It never had a member: `StepRail`, the only component its
 * comment ever named, sat in `UNDERIVABLE` instead, so the assertion
 * `expect(condition.floorRem).toBe(host!.floorRem)` never ran on
 * anything. #585's body and #518's #729 entry both stated that the
 * coupling was asserted; it was not, which is why nothing failed when
 * `StepRail`'s literal outlived the host query it was copied from. A
 * criterion that appears to hold a component to a rule and does not is
 * worse than no criterion, so it goes rather than gaining a member.
 *
 * `justification` is the new field (#564): every entry states, in
 * writing, why no intrinsic mechanism can do this job -- the burden the
 * check now puts on a query existing at all, not only on its number.
 *
 * A registry of CRITERIA, never of widths: every value below names an
 * instrument, a justification, or a reference to another condition, and
 * the number each resolves to is read off the source, not written here.
 */
type Criterion =
	| { readonly kind: 'overflow'; readonly justification: string }
	| {
			readonly kind: 'measure';
			readonly target: string;
			readonly cap: 'form-max' | 'measure';
			readonly justification: string;
	  }
	| { readonly kind: 'no-wrap'; readonly selectors: readonly string[]; readonly justification: string }
	| { readonly kind: 'single-row'; readonly selector: string; readonly justification: string };

const CRITERIA: Readonly<Record<string, Criterion>> = {
	'organisms/DataTable.svelte#1': {
		kind: 'overflow',
		justification:
			'A <table> versus one <dl> per record is a different DOM tree, not the same content laid out ' +
			'differently -- no intrinsic CSS mechanism swaps markup (ADR-0024), so a query is the only way ' +
			'to pick between the two trees a route renders.'
	},
	/*
	 * A width swap, not a DOM-tree swap (#2145): one button, full width in
	 * a narrow column and its own width in a wide one. The floor is where
	 * the column holds a reading measure: below it, prose runs the
	 * column's full width and the action under it does too.
	 */
	'atoms/Button.svelte#1': {
		kind: 'measure',
		target: '#width',
		cap: 'measure',
		justification:
			"A choice between two widths for one button: the column's (GOV.UK's narrow Button) and its own. " +
			'No intrinsic mechanism makes it: Switcher arithmetic on min-inline-size leaves an explicit ' +
			"minimum on the button in a wide column, which replaces a flex item's own (its longest word, " +
			"#1851), and calc-size(), which could say 'own width', is Chromium's alone. So the button keeps " +
			'its own width once its column holds a reading measure, and fills a narrower one, as the prose ' +
			'above it does.'
	},
	/*
	 * A presentation swap, not a DOM-tree swap or a width: the bar's controls
	 * show in full in a wide column, and collapse behind one "Filters"
	 * summary in a narrow one (GOV.UK/MOJ's filter pattern on a phone). The
	 * floor is where the busiest bar's field row (Name, Doula, Apply and
	 * "Clear filters", about 680px measured, so 43rem) shares one line. Its switches wrap
	 * onto a second line by design, so they do not set it. Below it the
	 * fields would stack into the first screen of a list.
	 */
	'molecules/FilterBar.svelte#1': {
		kind: 'single-row',
		selector: '.fields',
		justification:
			'Showing the controls or folding them behind a disclosure is a different presentation of the ' +
			'same markup, and what picks it is whether the field row fits on one line. Nothing intrinsic ' +
			'makes that choice: wrapping (Cluster) reflows the controls but never hides them, and a ' +
			"closed <details>' content needs a condition to be shown. The room it reads is the bar's own " +
			'container, never the window (ADR-0024).'
	},
	/*
	 * FilterRow's narrowing (#3613): the switches and selects sit in the
	 * row from 43rem of the row's own width and fold behind one "Filters"
	 * summary below it. What picks 43rem is whether the switches share one line
	 * in the row; below it they are not drawn.
	 */
	'molecules/FilterRow.svelte#1': {
		kind: 'single-row',
		selector: '.narrow-items',
		justification:
			'Drawing the switches in the row or behind a disclosure is a different presentation of the ' +
			'same markup, and a closed <details> needs a condition to show its content. Wrapping ' +
			'reflows the switches but never hides them. The room it reads is the row\'s own container, ' +
			'never the window (ADR-0024).'
	},
	// The start button is drawn as the primary Button, so its width swap
	// is Button's, judged the same way on its own demo's section.
	'atoms/Link.svelte#1': {
		kind: 'measure',
		target: '#start',
		cap: 'measure',
		justification:
			"The start button's own width or its column's, for the reason Button's entry gives: no " +
			'intrinsic mechanism picks between them without an explicit minimum (#1851). It keeps its own ' +
			'width once its column holds a reading measure, as the primary Button it is drawn as does.'
	},
};

/*
 * A condition that has no content question to derive a floor from, and is
 * therefore not justified but is also not silently accepted -- the same
 * shape as `continuum.svelte.spec.ts`'s `KNOWN_BROKEN`, and for the same
 * reason: an exception that names its ticket is visible, and one that
 * does not is a suppression.
 *
 * **Empty, and kept empty deliberately** (#585). Its only member was ever
 * `StepRail#1`, whose query tried to read whether `sidebar-l` had wrapped
 * -- and #585 measured that it read it wrong, by 2px on two hosts and by
 * 125px on `CheckAnswers` in its wide state, because a wrap is an event
 * no selector reports and the literal had outlived the host query it was
 * copied from. That component now renders one presentation with a
 * `<details>` the reader opens, so it authors no condition and is
 * discovered by nothing here. ADR-0024 rule 1 carries the general rule.
 *
 * Kept rather than deleted, exactly as `KNOWN_BROKEN` and `UNSWEPT` are:
 * an empty named hatch makes the next exception visible in a diff, and
 * deleting it would make one invisible instead.
 */
const UNDERIVABLE: Readonly<Record<string, string>> = {
	'molecules/RecordFacts.svelte#1': (
		"34rem is a decided floor (#3040, the founder's choice on #3026): from it the facts are cells that wrap " +
		"onto further rows, and below it each labeled fact is a row, label beside value, so a phone's first " +
		'screen is not four tall cells. The same facts sit in both layouts, in one tree, so no overflow, cap, ' +
		'no-wrap or single-row criterion has a failure to find just under it: the rows wrap their words and ' +
		'the cells wrap onto further rows. Permanent.'
	),
	'templates/RecordDetail.svelte#1': (
		"50rem is a decided floor (#3022, #3042), the sum of the section list's 13rem (an icon, a name and a mark stay on " +
		'one row), the gap, and a pane of about 34rem, so an 800px window draws the list beside the ' +
		'pane. The query swaps which of two displayed trees is drawn, the list alone or the list beside ' +
		'the pane, which no intrinsic mechanism does. Nothing breaks just below it: the pane is a ' +
		'flexible track, so the record does not overflow, wrap or lose a cap 48px under the floor, and ' +
		'no criterion kind has a failure to find there. What the width protects, a table in the pane ' +
		"staying a table, is each table's own floor in route-continuum. Permanent."
	),
	'templates/RecordDetail.svelte#2': (
		'34rem is the same decided floor as molecules/RecordFacts.svelte#1 (#3040, the founder\'s choice on #3026), ' +
		'read here by the loading placeholder so its bars stand where the landed facts will: below it each fact is a ' +
		'ruled row with its extra words hidden, from it the cells carry them in a row. A placeholder has no words of ' +
		'its own to overflow, wrap or lose a cap, and the same bars sit in both layouts, so no criterion kind has a ' +
		'failure to find just under it. Permanent, for as long as RecordFacts holds that floor.'
	),
	'molecules/RecordPanels.svelte#1': (
		'36rem is a decided floor (ADR-0077, #3665), two panels side by side: each an icon, a name and a value of a few ' +
		'words, with the gap between. Below it each panel is one line that opens, a native <details> whose closed content is ' +
		"shown by undoing the user agent's own content-visibility on ::details-content, as FilterBar does. Showing the " +
		'rows or folding them behind a summary is a different presentation of the same markup, which no intrinsic ' +
		'mechanism does: wrapping reflows the panels but never folds them. The rows wrap their words, so nothing ' +
		'overflows or loses a cap just under it, and no criterion kind has a failure to find there. Permanent.'
	),
	'molecules/RecordPanels.svelte#2': (
		'54rem is a decided floor (ADR-0077, #3665), three panels side by side, the floor of the two-panel query one panel ' +
		'wider. It folds the third panel for the reason RecordPanels#1 gives, and a Practice with two panels never reads it. ' +
		'The rows wrap their words, so nothing overflows or loses a cap just under it. Permanent.'
	),
	'organisms/StaffShell.svelte#1': (
		"48rem is a decided floor (#3505), the left nav's 15rem and a panel of 33rem. The query swaps which of two " +
		'navigations is drawn, the left nav or the phone\'s bottom bar with its More drawer, two trees with one always ' +
		'display:none, which no intrinsic mechanism does. The panel is a flexible track, so nothing overflows, wraps ' +
		'or loses a cap just under it, and no criterion kind has a failure to find there. Permanent.'
	),
	'templates/TwoLayer.svelte#1': (
		'52rem is a decided floor (#3505), the list column\'s 24rem and a panel of 28rem, which holds a Visit or an ' +
		'Invoice\'s facts on one line. The query swaps list beside panel for one layer at a time, three regions ' +
		'shown two ways, which no intrinsic mechanism does. The panel is a flexible track, so nothing overflows, ' +
		'wraps or loses a cap just under it. Permanent.'
	),
	'templates/TwoLayer.svelte#2': (
		'66rem is a decided floor (#3631) for a panel that is always shown, the Schedule\'s month: a list that gives ' +
		'up width first, down to 18rem, beside the 48rem the month keeps for names. The query moves the list beside ' +
		'the panel or under it, the same three regions shown two ways, which no intrinsic mechanism does. The panel ' +
		'is a flexible track, so nothing overflows, wraps or loses a cap just under it. Permanent.'
	),
	'organisms/PortalShell.svelte#1': (
		"48rem is a decided floor (#3513), the left nav's 15rem and a panel of 33rem. The query swaps which of two " +
		"navigations is drawn, the left nav or the phone's bottom bar with its More drawer, two trees with one always " +
		'display:none, which no intrinsic mechanism does. The panel is a flexible track, so nothing overflows, wraps ' +
		'or loses a cap just under it, and no criterion kind has a failure to find there. Permanent.'
	),
	'organisms/OnCallBar.svelte#1': (
		'32rem is where the axis has room for a label every week, not a content-derived floor: below it the ' +
		'labels of every second week are hidden (visibility, not display, so nothing reflows) and a label never ' +
		'wraps (white-space: nowrap) or overflows, since each is placed by percent inside its own overflow-clipped ' +
		'lane. The bars themselves are percent-placed and have no layout to change at it. Permanent.'
	),
	'organisms/Drawer.svelte#1': (
		'28rem is a decided panel width (#1502), not a content-derived floor: the drawer renders the ' +
		'same markup and the same content on both sides of it, and what changes is which browser API ' +
		"opens the dialog (showModal() versus show()), never the DOM tree -- so there is no 'does the " +
		"content overflow' question for `overflow` (there is one tree, not two) and no cap, no-wrap or " +
		'single-row question either. The query itself still has to exist (rule 2 is about the LITERAL, ' +
		'not about whether a query may exist at all): a native <dialog> has exactly two open methods ' +
		'and no CSS mechanism picks between them, so the choice is this query, a hand-written focus trap ' +
		'(the ticket forbids one), or opening non-modally and measuring afterward, which would flash the ' +
		'wrong presentation before correcting it. Permanent, not a will-fix -- there is no follow-up ' +
		'ticket that replaces this with a derived floor, because the panel width it reads is never going ' +
		'to become one. #1521 is the ticket the number belongs to.'
	)
};

// `../../lib/components/organisms/DataTable.svelte` -> `organisms/DataTable.svelte#1`
function toRegistryKey(condition: Condition): string {
	return condition.file.replace('../../lib/components/', '') + '#' + condition.index;
}

const pageModules = import.meta.glob<PageModule>('./*/+page.svelte', { eager: true });
const demos = toDemos(pageModules, [
	...atomPages,
	...moleculePages,
	...organismPages,
	...templatePages
]);

function demoForCondition(condition: Condition) {
	const componentName = condition.file.split('/').at(-1)!.replace(/\.svelte$/, '');
	const slug = toSlug(componentName);
	const demo = demos.find((d) => d.slug === slug);
	if (!demo) throw new Error(`no style-guide demo for ${slug} (${condition.key})`);
	return demo;
}

if (!customElements.get('stack-l')) registerLayoutPrimitives();

/*
 * The mount procedure is `continuum.ts`'s `mountInFrame` (#570), no longer
 * a copy of it: an unconstrained container-type frame, the base size
 * re-resolved against it (#544), and a wait for the real webfont without
 * which this check measured the fallback face on CI (#550). It used to be
 * copied here with a note saying so, because it lived inline in
 * `continuum.svelte.spec.ts`'s own `it` and no check could call it. One
 * instrument, not two -- which is what GLOSSARY.md's "one artifact seen two
 * ways" asks of this file and that one.
 */

/*
 * Decision #1 (#564): a floor is measured with emergency wrapping
 * neutralized, because `overflow-wrap: anywhere` changes what happens
 * after content stops fitting, not when it stops fitting -- so the
 * overflow criterion would report a break as fixed exactly when it is
 * still there, rescued.
 */
function neutralizeWrap(): HTMLStyleElement {
	const style = document.createElement('style');
	style.textContent = '* { overflow-wrap: normal !important; word-break: normal !important; }';
	document.head.append(style);
	return style;
}

function isOverflowAcceptable(measurement: OverflowMeasurement): boolean {
	return (
		measurement.needed - measurement.given <= TOLERANCE &&
		measurement.spill === undefined &&
		measurement.inlineSpill === undefined
	);
}

/*
 * The cap a measure-criterion column is judged against, resolved the same
 * way the demo's own content resolves it -- a probe inside the frame
 * (so it inherits the pairing's re-resolved base size) rather than a
 * literal copied from `tokens.css`, so a token change cannot make this
 * check quietly stale.
 */
function capProbe(frame: HTMLElement, cap: 'form-max' | 'measure'): HTMLElement {
	const probe = document.createElement('div');
	probe.style.inlineSize = cap === 'form-max' ? 'var(--form-max)' : 'var(--measure)';
	probe.style.fontSize = 'var(--text-body-size)';
	frame.append(probe);
	return probe;
}

function isCapAcceptable(measurement: CapMeasurement): boolean {
	return measurement.capPx - measurement.reachedPx <= TOLERANCE;
}

// `--form-max` / `--measure`, not `criterion.cap`'s bare `'form-max'` /
// `'measure'`: the report should name the actual custom property, not the
// registry's own internal spelling of it.
function capCustomProperty(cap: 'form-max' | 'measure'): string {
	return cap === 'form-max' ? '--form-max' : '--measure';
}

/*
 * Line count via `Range#getClientRects`, not `getBoundingClientRect`'s
 * height against a computed `line-height`: `.row`'s three cells share one
 * CSS Grid row and stretch to match whichever of them is tallest, so a
 * WRAPPING value inflates its sibling `<dt>`'s and `.action`'s own boxes
 * to the same height even when neither cell's own text has wrapped at
 * all -- measured directly on `/style-guide/check-answers`, that false
 * positive never cleared even at 1600px, because the long email value
 * always wraps somewhere. A `Range` over the element's own contents does
 * not share the grid row's stretch, so its rects reflect only the text
 * actually inside it.
 */
function lineCount(element: Element): number {
	const range = document.createRange();
	range.selectNodeContents(element);
	return range.getClientRects().length;
}

function isWrapAcceptable(measurement: WrapMeasurement): boolean {
	return measurement.wrapped.length === 0;
}

/*
 * One criterion-branch, shared by the sufficiency test (every
 * environment, at the floor) and the minimality test (canonical
 * environment only, below it) -- each now its own `it()` with its own
 * mount, so this is what keeps the three criteria' measuring logic
 * written once rather than twice.
 */
function assertCriterionAt(
	frame: HTMLElement,
	condition: Condition,
	criterion: Criterion,
	px: number,
	isExpected: boolean
): void {
	const { key } = condition;
	switch (criterion.kind) {
		case 'overflow': {
			const wrap = neutralizeWrap();
			try {
				const given = atConditionWidth(frame, condition, px, TOLERANCE);
				const measurement = measureOverflow(frame, given);
				expect(isOverflowAcceptable(measurement), overflowFloorReport(key, measurement)).toBe(
					isExpected
				);
			} finally {
				wrap.remove();
			}
			break;
		}
		case 'no-wrap': {
			atConditionWidth(frame, condition, px, TOLERANCE);
			const measurement = measureWrap(frame, px, criterion.selectors, lineCount);
			expect(isWrapAcceptable(measurement), wrapFloorReport(key, measurement)).toBe(isExpected);
			break;
		}
		case 'single-row': {
			atConditionWidth(frame, condition, px, TOLERANCE);
			const row = frame.querySelector(criterion.selector);
			expect(row, `${criterion.selector} not found for ${key}`).not.toBeNull();
			const items = [...row!.children] as HTMLElement[];
			expect(items.length, `${criterion.selector} has no items for ${key}`).toBeGreaterThan(0);
			// One row when every item overlaps the same band: the highest top is
			// above the lowest bottom. Not "equal tops", which a row that aligns
			// its items to the bottom (a field beside its Apply) never has.
			const boxes = items.map((item) => item.getBoundingClientRect());
			const areOnOneRow =
				Math.max(...boxes.map((box) => box.top)) - Math.min(...boxes.map((box) => box.bottom)) < -TOLERANCE;
			const rows = new Set(boxes.map((box) => Math.round(box.bottom))).size;
			expect(
				areOnOneRow,
				`${key}: given ${px}px, ${items.length} items across ${rows} row(s) (single-row criterion).`
			).toBe(isExpected);
			break;
		}
		default: {
			const probe = capProbe(frame, criterion.cap);
			const target = frame.querySelector(criterion.target);
			expect(target, `${criterion.target} not found for ${key}`).not.toBeNull();
			const capLabel = capCustomProperty(criterion.cap);
			atConditionWidth(frame, condition, px, TOLERANCE);
			const measurement = measureCap(px, capLabel, target!, probe);
			expect(isCapAcceptable(measurement), capFloorReport(key, measurement)).toBe(isExpected);
		}
	}
}

describe('the floor check (#564)', () => {
	it('never lets an @container condition escape discovery in a shape the check does not recognize', () => {
		// Decision #3: a floor stays a rem literal. A px value, a
		// min-inline-size, or a second joined condition parses as nothing
		// today rather than as a condition with no criterion -- this is
		// the test that catches THAT silent gap, not the registry test
		// above, which only catches a condition `findConditions` already
		// found.
		const malformed = findMalformedConditions(sources);
		expect(malformed.map((m) => `${m.file}:${m.line} -- ${m.raw}`)).toEqual([]);
	});

	it('never accepts a floor that resolves below the conformance commitment', () => {
		// The mistake this catches by name: CheckAnswers' row condition
		// was first measured under the overflow criterion at 284px,
		// which parses fine and looks like a plausible narrow floor, but
		// fires across the WHOLE continuum this repo verifies -- the
		// narrow branch it is meant to switch away from is unreachable,
		// which is GLOSSARY.md's own failure sentence (`overflowReport`'s
		// "one configuration at every available space"). A floor this
		// low is evidence the criterion was wrong, not evidence of a
		// narrow floor, so it fails here rather than shipping quietly.
		const tooLow = findConditionsBelowConformance(sources);
		expect(tooLow.map((m) => `${m.file}:${m.line} -- ${m.raw}`)).toEqual([]);
	});

	it('has a criterion for every discovered condition', () => {
		const unregistered = conditions
			.map((condition) => toRegistryKey(condition))
			.filter((key) => !Object.hasOwn(CRITERIA, key))
			.filter((key) => !Object.hasOwn(UNDERIVABLE, key));
		expect(unregistered, unregistered.join(', ')).toEqual([]);
	});

	/*
	 * An exception has to stay pointed at its ticket. If the condition is
	 * gone, or has grown a real criterion, the exception is stale and says
	 * so here rather than sitting in the file forever.
	 */
	it('names no exception the source no longer has', () => {
		const discoveredKeys = new Set(conditions.map((condition) => toRegistryKey(condition)));
		const stale = Object.keys(UNDERIVABLE).filter(
			(key) => !discoveredKeys.has(key) || Object.hasOwn(CRITERIA, key)
		);
		expect(stale, stale.join(', ')).toEqual([]);
	});

	it('names no criterion the source no longer has', () => {
		const discoveredKeys = new Set(conditions.map((condition) => toRegistryKey(condition)));
		const stale = Object.keys(CRITERIA).filter((key) => !discoveredKeys.has(key));
		expect(stale, stale.join(', ')).toEqual([]);
	});

	/*
	 * The burden of proof (#564): a query is an authored threshold, the
	 * opposite of the intrinsic mechanisms this repo otherwise reaches
	 * for, so existing at all needs its own written reason -- not just a
	 * criterion to be judged by once it exists. A minimum length rather
	 * than mere presence, so a placeholder string cannot stand in for an
	 * actual argument.
	 */
	const MINIMUM_JUSTIFICATION_LENGTH = 40;

	it('has a justification for existing at all, for every criterion', () => {
		const unjustified = Object.entries(CRITERIA)
			.filter(([, criterion]) => criterion.justification.trim().length < MINIMUM_JUSTIFICATION_LENGTH)
			.map(([key]) => key);
		expect(unjustified, unjustified.join(', ')).toEqual([]);
	});

	for (const condition of conditions) {
		const key = toRegistryKey(condition);
		const criterion = CRITERIA[key];
		if (!criterion) continue; // reported by the registry test above

		const floorPx = remToPx(condition.floorRem);
		/*
		 * How far below the floor minimality probes, and the only part of
		 * this check that is a compromise rather than a measurement.
		 *
		 * A floor has to be sufficient in EVERY environment, so it is the
		 * largest fixed point across them. Minimality is asserted in one,
		 * so it is judged against that one's fixed point. Where the
		 * canonical environment needs LESS room than another -- which
		 * happens, because the canonical rasterizer draws mixed text wider
		 * but its `0` narrower, so `ch`-derived caps and chip rows land
		 * lower there -- those two numbers differ by the cross-environment
		 * spread, and a probe shallower than that spread asks for a floor
		 * that cannot exist. It was measured at 8px on both OverviewHub
		 * and RecordDetail, exactly the depth a fixed 2 * RESOLUTION
		 * probed, and no literal satisfied both halves.
		 *
		 * So the depth scales with the floor and keeps a hard minimum: 5%,
		 * never less than 2 * RESOLUTION. That is far wider than any
		 * spread measured here (8px against 19px at RecordDetail's floor,
		 * 50px at OverviewHub's) and far tighter than the errors this
		 * exists to catch -- the 60rem set this ticket removed was 200px
		 * to 600px too large, which is 20% to 60%. Minimality still says
		 * "this number was measured, not chosen"; it no longer claims to
		 * pin the fixed point to the sweep's own resolution, which was
		 * never a claim any single literal could support across
		 * environments.
		 */
		const probeDepthPx = Math.max(2 * RESOLUTION, Math.round(floorPx * 0.05));
		const belowFloorPx = floorPx - probeDepthPx;

		it(`${key} is sufficient at its floor (${condition.floorRem}rem)`, async () => {
			const { run, frame } = await mountInFrame(demoForCondition(condition).component);
			try {
				forceLive(condition, scopeClasses(frame));
				assertCriterionAt(frame, condition, criterion, floorPx, true);
			} finally {
				run.remove();
			}
		});

		const minimalityName = `${key} is minimal: not acceptable ${probeDepthPx}px below its floor`;
		/*
		 * Minimality only in the canonical environment (`continuum.ts`'s
		 * `isCanonicalEnvironment`) -- see the file-level comment for why.
		 * `it.skip` rather than omitting the test entirely, so `bun run
		 * test:unit` on a contributor's own machine shows this as skipped
		 * in the output rather than reading as a property nobody thought
		 * to check; the "(skipped outside...)" suffix says why without
		 * needing the source open.
		 */
		if (isCanonicalEnvironment()) {
			it(minimalityName, async () => {
				const { run, frame } = await mountInFrame(demoForCondition(condition).component);
				try {
					forceLive(condition, scopeClasses(frame));
					assertCriterionAt(frame, condition, criterion, belowFloorPx, false);
				} finally {
					run.remove();
				}
			});
		} else {
			it.skip(`${minimalityName} (skipped outside the canonical environment)`, () => {});
		}
	}
});

/*
 * What the floor check's own overflow measurement does to a disclosure
 * before it measures one (#1124).
 *
 * The sweep learned to open a closed `<details>` on #710 and this check was
 * deliberately left alone: it takes its own measurement, and no condition it
 * has discovered sits behind a disclosure today. That made the gap latent
 * rather than live, and latent is still blind -- the day a component
 * declares a content floor for a tree inside a disclosure, sufficiency
 * passes because an empty box overflows nothing and minimality fails to
 * fail, which reads as the floor being wrong rather than as the instrument
 * being unable to see.
 *
 * The subject is `continuum.ts`'s own `frameHolding`/`ledgerMarkup` rather
 * than a second copy beside this file, and the fix is that module's
 * `openDisclosures` rather than a second copy of the query -- the same
 * instrument, reached from the second of its two measurements.
 *
 * The first assertion is the blind spot itself, kept rather than deleted:
 * a plain `scrollWidth` read is exactly what `measureOverflow` was before
 * this ticket, and it is the guard on everything the rest rests on.
 */
describe("the floor check's overflow measurement, over a closed disclosure (#1124)", () => {
	// ADR-0024's own number, named rather than restated as a literal.
	const AT_WIDTH = CONFORMANCE_COMMITMENT;

	it('adds nothing to the frame scroll width while the disclosure stays closed', () => {
		const { frame, remove } = frameHolding(ledgerMarkup());
		try {
			atWidth(frame, AT_WIDTH);

			expect(frame.scrollWidth).toBe(AT_WIDTH);
		} finally {
			remove();
		}
	});

	it('measures the content a closed disclosure was hiding', () => {
		const { frame, remove } = frameHolding(ledgerMarkup());
		try {
			atWidth(frame, AT_WIDTH);

			const measurement = measureOverflow(frame, AT_WIDTH);

			expect(measurement.needed).toBeGreaterThanOrEqual(OVERFLOWING);
			expect(isOverflowAcceptable(measurement)).toBe(false);
		} finally {
			remove();
		}
	});

	/*
	 * `querySelector` deliberately, as in `continuum.svelte.spec.ts`'s own
	 * pair, and for the same named reason (`.claude/rules/svelte-tests.md`
	 * case 3: a fact about the document with no element for an accessible
	 * query to ask about). What this asserts is a fact about the INSTRUMENT
	 * -- that it put back the DOM property it changed -- and `open` is that
	 * property, where a `<summary>`'s `aria-expanded` would assert the
	 * browser's mapping of it instead. The same case covers the class
	 * selectors below: this block's subjects are hand-built markup standing
	 * in for a rendered screen, and what is asserted of them is geometry,
	 * which the accessible tree does not carry at all.
	 */
	it('leaves the disclosure closed again afterwards', () => {
		const { frame, remove } = frameHolding(ledgerMarkup());
		try {
			atWidth(frame, AT_WIDTH);
			measureOverflow(frame, AT_WIDTH);

			expect(frame.querySelector('details')?.open).toBe(false);
		} finally {
			remove();
		}
	});

	it('leaves a disclosure the subject ships open alone', () => {
		const { frame, remove } = frameHolding(ledgerMarkup(true));
		try {
			atWidth(frame, AT_WIDTH);
			measureOverflow(frame, AT_WIDTH);

			expect(frame.querySelector('details')?.open).toBe(true);
		} finally {
			remove();
		}
	});

	/*
	 * A measurement must not be an action -- the same property #710 pinned
	 * on the sweep, restated here because this is a second caller of the
	 * open/undo pair and the property belongs to the caller's own task, not
	 * to the pair in the abstract. The Staff roster loads a row's histories
	 * from an `ontoggle` handler, so a measurement that left a handler
	 * seeing `open` would make measuring a screen issue that screen's
	 * requests.
	 */
	it('never lets a toggle handler see the disclosure open', async () => {
		const { frame, remove } = frameHolding(ledgerMarkup());
		try {
			const openStates: boolean[] = [];
			const disclosure = frame.querySelector('details')!;
			disclosure.addEventListener('toggle', () => {
				openStates.push(disclosure.open);
			});

			atWidth(frame, AT_WIDTH);
			const measurement = measureOverflow(frame, AT_WIDTH);
			await afterQueuedToggles();

			// That the measurement saw the hidden content is what says it
			// really did open the disclosure -- without it this passes on a
			// measurement that never touched one.
			expect(measurement.needed).toBeGreaterThanOrEqual(OVERFLOWING);
			expect(openStates).not.toContain(true);
		} finally {
			remove();
		}
	});
	/*
	 * The guard on why this measurement and no other (#1124). `floor.ts`
	 * states as a MEASURED fact that a closed disclosure's descendants still
	 * answer for their own geometry, which is what makes the overflow
	 * criterion the only one of the four that was blind -- and a claim a
	 * comment makes and nothing asserts goes stale silently the day this
	 * engine changes its mind about a closed `<details>`. These two say it
	 * out loud instead, one per criterion that reads descendant geometry.
	 *
	 * Neither opens the disclosure to reach its own numbers: they read the
	 * closed state and the open state and compare, so a regression shows up
	 * as the two disagreeing rather than as an absolute number nobody can
	 * check.
	 */
	const WRAPPING = `<details><summary>Show</summary><p class="label" style="inline-size: 40px">a label long enough that it has to wrap</p></details>`;

	it('leaves the no-wrap criterion reading the same lines closed as open', () => {
		const { frame, remove } = frameHolding(WRAPPING);
		try {
			atWidth(frame, AT_WIDTH);
			const closed = measureWrap(frame, AT_WIDTH, ['.label'], lineCount);
			frame.querySelector('details')!.open = true;
			void frame.offsetWidth;
			const open = measureWrap(frame, AT_WIDTH, ['.label'], lineCount);

			expect(closed.wrapped.length).toBeGreaterThan(0);
			expect(closed.wrapped).toEqual(open.wrapped);
		} finally {
			remove();
		}
	});

	const TWO_ROWS =
		'<details><summary>Show</summary>' +
		'<div class="row" style="display: flex; flex-wrap: wrap; inline-size: 40px">' +
		'<span style="inline-size: 40px">one</span><span style="inline-size: 40px">two</span>' +
		'</div></details>';

	it('leaves the single-row criterion reading the same rows closed as open', () => {
		const { frame, remove } = frameHolding(TWO_ROWS);
		try {
			atWidth(frame, AT_WIDTH);
			const items = [...frame.querySelector('.row')!.children] as HTMLElement[];
			const closedRows = new Set(items.map((item) => Math.round(item.getBoundingClientRect().top)));
			frame.querySelector('details')!.open = true;
			void frame.offsetWidth;
			const openRows = new Set(items.map((item) => Math.round(item.getBoundingClientRect().top)));

			expect(closedRows.size).toBe(2);
			expect([...closedRows]).toEqual([...openRows]);
		} finally {
			remove();
		}
	});
});

/*
 * The same measurement, over a disclosure that loads its content on open
 * (#1126).
 *
 * #1124 gave this measurement the sweep's own open/undo pair and inherited
 * the limit that came with it: a disclosure whose content arrives from a
 * fetch was measured on the word `Loading...`, here as much as in the
 * sweep. The fix is one function for both, and this block is what says so
 * about this one rather than leaving it to the other instrument's tests --
 * the floor check reaches every subject through `mountInFrame`, which is
 * where `revealDisclosures` runs, so what these two assert about the
 * measurement is what the floor check gets for every component it mounts.
 *
 * The first assertion is the blind spot itself, kept for the reason the
 * block above keeps its own: it is the guard on the claim the second one
 * rests on.
 */
describe("the floor check's overflow measurement, over a disclosure that loads on open (#1126)", () => {
	const AT_WIDTH = CONFORMANCE_COMMITMENT;

	it('measures the loading state when nothing has prepared the disclosure', async () => {
		const { frame, remove, loads } = frameHoldingLoadingLedger();
		try {
			atWidth(frame, AT_WIDTH);

			const measurement = measureOverflow(frame, AT_WIDTH);
			// The load count is read after the queued toggles have had their
			// turn, never in the same one: a `toggle` is dispatched from an
			// element task, so a count read here would be zero whatever this
			// measurement did to the disclosure -- a guard that cannot fail.
			await afterQueuedToggles();

			expect(measurement.needed).toBe(AT_WIDTH);
			expect(isOverflowAcceptable(measurement)).toBe(true);
			// And it asked the screen for nothing to reach that number, which
			// is the property the fix had to keep rather than trade.
			expect(loads()).toBe(0);
		} finally {
			remove();
		}
	});

	it('measures the content a disclosure loaded on open', async () => {
		const { frame, remove, loads } = frameHoldingLoadingLedger();
		try {
			await revealDisclosures(frame, 'The loading ledger');
			atWidth(frame, AT_WIDTH);

			const measurement = measureOverflow(frame, AT_WIDTH);

			expect(measurement.needed).toBeGreaterThanOrEqual(OVERFLOWING);
			expect(isOverflowAcceptable(measurement)).toBe(false);
			expect(loads()).toBe(1);
		} finally {
			remove();
		}
	});
});

/*
 * The block half of the overflow criterion (#1573). A top bar's wide tree
 * is only ever mounted here, above the continuum sweep's ceiling, so this
 * is the measurement that has to see a Practice name drawing out of a
 * fixed-height bar there -- a spill that leaves `scrollWidth` exactly the
 * width the frame was given.
 */
describe("the floor check's overflow measurement, over a box too short for its content (#1573)", () => {
	const AT_WIDTH = CONFORMANCE_COMMITMENT;

	it('finds the spill at a width where nothing overflows inline', () => {
		const { frame, remove } = frameHolding(barMarkup());
		try {
			atWidth(frame, AT_WIDTH);

			const measurement = measureOverflow(frame, AT_WIDTH);

			expect(measurement.needed).toBe(AT_WIDTH);
			expect(measurement.spill?.element).toBe('div.bar');
			expect(isOverflowAcceptable(measurement)).toBe(false);
			expect(overflowFloorReport('The bar', measurement)).toContain('div.bar needed');
		} finally {
			remove();
		}
	});

	it('accepts the same content in a box that grows to it', () => {
		const { frame, remove } = frameHolding(barMarkup('visible', 'min-block-size'));
		try {
			atWidth(frame, AT_WIDTH);

			const measurement = measureOverflow(frame, AT_WIDTH);

			expect(measurement.spill).toBeUndefined();
			expect(isOverflowAcceptable(measurement)).toBe(true);
		} finally {
			remove();
		}
	});
});

/*
 * The inline half of the box criterion (#1851). The Staff bar's wide nav is
 * only ever mounted here, and a link in it that shrank below its words drew
 * over the next one while the row reported exactly the width it was given
 * (#1850) -- which minimality read as a floor set too high.
 */
describe("the floor check's overflow measurement, over a row whose items shrink below their words (#1851)", () => {
	const AT_WIDTH = CONFORMANCE_COMMITMENT;

	it('finds the spill at a width where nothing overflows the frame', () => {
		const { frame, remove } = frameHolding(rowMarkup('2.75rem'));
		try {
			atWidth(frame, AT_WIDTH);

			const measurement = measureOverflow(frame, AT_WIDTH);

			expect(measurement.needed).toBe(AT_WIDTH);
			expect(measurement.inlineSpill?.element).toBe('a');
			expect(isOverflowAcceptable(measurement)).toBe(false);
			expect(overflowFloorReport('The row', measurement)).toContain('its a needed');
		} finally {
			remove();
		}
	});
});

/*
 * The table-fit criterion a route's floor is judged by (#1945), run by
 * `route-continuum.svelte.spec.ts` against each route's fixture. These are
 * its two edges, on hand-built markup: a table wider than its container,
 * which the overflow criterion cannot see once its words wrap, and a
 * container with no table at all, which must not pass for one that fits.
 */
describe('the table-fit criterion (#1945)', () => {
	const AT_WIDTH = CONFORMANCE_COMMITMENT;

	it('reads a table narrowed below its natural width as not fitting', () => {
		const words = 'A Practice name long enough to wrap in its cell '.repeat(3);
		const { frame, remove } = frameHolding(
			`<table><tr><td>${words}</td><td>${words}</td></tr></table>`
		);
		try {
			atWidth(frame, AT_WIDTH);

			const measurement = measureTableFit(frame);

			expect(measurement.given).toBe(AT_WIDTH);
			expect(measurement.needed[0]).toBeGreaterThan(AT_WIDTH);
			expect(isTableFitAcceptable(measurement, TOLERANCE)).toBe(false);
			expect(tableFitReport('The table', measurement)).toContain('its tables need');
		} finally {
			remove();
		}
	});

	/*
	 * #1981: a row's own controls wrap by design, so the criterion holds
	 * the `actions` column to its widest control. Three buttons in a row
	 * need more than the frame; any one of them beside the short cell does
	 * not.
	 */
	it('holds a row of controls to its widest control, not the whole row', () => {
		const buttons = ['Edit membership', 'Send a recovery code', 'Remove from practice']
			.map((label) => `<button type="button">${label}</button>`)
			.join(' ');
		const { frame, remove } = frameHolding(
			`<table><tr><td>Bo Ng</td><td class="actions">${buttons}</td></tr></table>`
		);
		try {
			atWidth(frame, AT_WIDTH);
			const table = frame.querySelector('table')!;
			table.style.inlineSize = 'max-content';
			const wholeRow = table.getBoundingClientRect().width;
			table.style.inlineSize = '';

			const measurement = measureTableFit(frame);

			expect(wholeRow).toBeGreaterThan(AT_WIDTH);
			expect(isTableFitAcceptable(measurement, TOLERANCE)).toBe(true);
		} finally {
			remove();
		}
	});

	/*
	 * #2091: the wrapping column is held at its longest word, so a long
	 * note beside a short fact fits a frame its one line would not, and
	 * the hold is undone once the table is read.
	 */
	it('holds a wrapping column to its longest word, not its line', () => {
		const note = 'Discussed the birth plan and practiced positions for early labor at home. '.repeat(2);
		const { frame, remove } = frameHolding(
			`<table><tr><td>Prenatal</td><td class="wraps">${note}</td></tr></table>`
		);
		try {
			atWidth(frame, AT_WIDTH);
			const table = frame.querySelector('table')!;
			const cell = frame.querySelector<HTMLElement>('.wraps')!;
			table.style.inlineSize = 'max-content';
			const wholeLine = table.getBoundingClientRect().width;
			table.style.inlineSize = '';

			const measurement = measureTableFit(frame);

			expect(wholeLine).toBeGreaterThan(AT_WIDTH);
			expect(isTableFitAcceptable(measurement, TOLERANCE)).toBe(true);
			expect(cell.style.inlineSize).toBe('');
			expect(cell.style.overflowWrap).toBe('');
		} finally {
			remove();
		}
	});

	it('refuses a container that holds no table', () => {
		const { frame, remove } = frameHolding('<p>Nothing here.</p>');
		try {
			atWidth(frame, AT_WIDTH);

			const measurement = measureTableFit(frame);

			expect(isTableFitAcceptable(measurement, TOLERANCE)).toBe(false);
			expect(tableFitReport('The table', measurement)).toContain('it holds no table');
		} finally {
			remove();
		}
	});
});
