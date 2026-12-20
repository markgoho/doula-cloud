<script module lang="ts">
	/**
	 * Which of this component's two trees is rendering a caller's snippet
	 * (#666). Both trees exist in the DOM at every width -- the container
	 * query below picks which one is displayed, it does not choose which
	 * one is built -- so a caller's snippet runs twice per row, and an id
	 * it assigns would otherwise exist twice in the document. An id has to
	 * be unique: `aria-describedby` and every other id reference resolve
	 * to the first match in tree order, which is always the `<table>`
	 * copy, whether or not that is the copy on screen.
	 *
	 * A caller that assigns no id ignores this parameter, and a snippet
	 * that declares fewer parameters still satisfies the type, so nothing
	 * has to change for callers this does not concern.
	 */
	export type DataTableView = 'table' | 'record';

	import type { Snippet } from 'svelte';
	import type { NonEmpty } from '#lib/nonEmpty.js';

	interface Column<T> {
		label: string;
		accessor: (row: T) => string;
		/*
		 * Explicit, not inferred from what accessor(row) returns (#509):
		 * accessor already formats to a string -- Billing's Quantity column
		 * returns "+3", not 3 -- so there is no numeric value left at render
		 * time to infer from. The caller knows a column is a quantity or an
		 * amount before it is ever formatted, so it says so here. GOV.UK's
		 * Table guidance: right-align numbers so digits compare by place
		 * value; tabular figures are what actually lines them up in a
		 * proportional typeface, and the brief asks for both together
		 * wherever a number is compared (brief.md's Typography section), so
		 * one flag turns on both.
		 */
		numeric?: boolean;
		/*
		 * The activity ledger's own signature treatment (brief.md's "One
		 * signature component", amended on #433): "a fixed date column in
		 * `meta` at tabular figures, the event in `body`, the actor in
		 * `on-surface-muted`". Independent of `numeric` -- a meta date reads
		 * start-aligned, not end-aligned like a quantity -- so a column picks
		 * at most one of the two, never both. Applies to the body cell only:
		 * the header keeps this table's one heading style regardless of what
		 * a column's own values look like, the same way `numeric`'s
		 * alignment is the one part of that flag the header shares.
		 */
		variant?: 'meta' | 'body' | 'muted';
		/*
		 * ADR-0022: "the exact instant is carried underneath and never
		 * replaced -- the rendered element keeps the full timestamp as its
		 * machine-readable value, so a screen reader, a hover and a
		 * copy-paste all get the real one." A relative or absolute display
		 * string (dates.ts's formatActivityTimestamp) is what accessor
		 * returns; datetimeAccessor is the same row's ISO instant, wrapping
		 * the cell in a native `<time datetime>` rather than plain text.
		 * Optional because most columns are not a timestamp at all.
		 *
		 * Honored on the first column while `rowHref` is set, too (#905):
		 * the `<time>` wraps the row link rather than replacing it, so the
		 * link's destination, its visible text and its accessible name are
		 * exactly what they would be without this property. A `<time>` that
		 * carries a `datetime` attribute takes phrasing content, and an
		 * `<a>` is phrasing content, so nothing about the link has to bend
		 * for the instant to ride along.
		 */
		datetimeAccessor?: (row: T) => string;
		/*
		 * #264: a Client row's Engagement rollup is more than one line per
		 * row -- Contract status, the Doula on it, Engagement status, each on
		 * its own line, none of it a single string `accessor` could return.
		 * `rowActions`'s `content` is this component's only other row-level
		 * custom-content seam, so this reuses its exact
		 * shape rather than inventing a second one: a per-COLUMN snippet
		 * alongside `rowActions`' per-ROW one. Rendered instead of
		 * `accessor`/`datetimeAccessor` in both the `<table>` and the
		 * record-view `<dl>`, never alongside them -- `accessor` stays
		 * required on a `content` column (never called, but non-optional
		 * so every other column's call site is untouched, with no new
		 * "what if this is missing" branch to test).
		 *
		 * NOT rendered on the first column while `rowHref` is set (#905):
		 * the row link wins there, and the snippet is skipped. This is a
		 * refusal, not an oversight -- a `content` snippet is arbitrary
		 * caller markup, and wrapping arbitrary markup in one row link is
		 * not a promise this component can keep, unlike a formatted
		 * timestamp string, which is exactly the shape `<time>` expects.
		 * A column that needs both puts its snippet anywhere but first.
		 *
		 * Its second parameter is the view discriminator `rowActions.content`
		 * carries, for the same reason and on the same terms -- see
		 * `DataTableView`. Keeping the two shapes identical is the point of
		 * the paragraph above; giving one of them the discriminator and not
		 * the other would make that paragraph false.
		 */
		content?: Snippet<[row: T, view: DataTableView]>;
		/*
		 * The one column of a table that wraps (#2091): a Practice's own
		 * prose -- a Visit's notes -- beside columns of facts. It takes the
		 * width the other columns leave and wraps its text there, while
		 * every other plain cell keeps its content width on one line, so a
		 * date, a Type or a name is never narrowed to make room for a
		 * sentence. Without it, shrink-to-fit (#542) sizes every column to
		 * its content, a sentence pushes the table's floor past the room a
		 * page has, and a lower floor broke "Prenatal" and "Change"
		 * mid-word.
		 *
		 * The floor of a table with this column is measured with the
		 * column at its minimum -- its longest word -- not its longest line
		 * (`floor.ts`'s `measureTableFit`). One per table: a second would
		 * share the room by content again, which is what this exists to
		 * stop. It does not combine with `columnWidths="even"`, whose fixed
		 * layout gives every column the same share whatever it holds.
		 */
		wraps?: boolean;
		/**
		 * The one column of a `columnWidths="one-line"` table that may wrap.
		 * Every other column keeps its content's width on one line. This one
		 * is at least its track (`--data-table-grows-track` on an ancestor, a
		 * width the route measures its busiest value at), so the columns after
		 * it start at one place whichever rows are shown; a longer value takes
		 * its own one-line width while the frame has room, and wraps only
		 * where the frame is too narrow for the table. Read only by that
		 * layout. One per table.
		 */
		grows?: boolean;
		/**
		 * The width this column is held at in a `columnWidths="one-line"`
		 * table, a CSS length with the cell's own insets in it: the room its
		 * busiest real value takes, so the columns after it start at one place
		 * whichever rows are shown. A longer value takes its own width. On the
		 * `grows` column it is the width that column wraps down from where the
		 * frame runs out. Read only by that layout.
		 */
		track?: string;
		/**
		 * The row link's accessible name already says this column's value
		 * ("Quinn Dunmore, Fri Nov 13, 2:00pm" says the When), so a screen
		 * reader skips the cell, and on a compact card its label, and hears the
		 * fact once. The name keeps the fact, so a list of links still tells two
		 * rows of one Client apart; a description would not. Read only with
		 * `rowHref` and `rowLinkLabel`, never on the first column, and not on a
		 * `list` card, whose label stands in its own term.
		 */
		namedByRowLink?: boolean;
		/**
		 * On a `compact` card, the word drawn before the value in place of the
		 * column's label, which is then not read: the card says "Due Fri Dec 4",
		 * seen once and heard once. Without it the label is read and not drawn.
		 * Read only by that layout.
		 */
		recordLabel?: string;
		/**
		 * On a `compact` card, drawn on the title's line after the title, a
		 * status beside the name it belongs to, and not among the fields below
		 * it. Its label is still read. A card with one has no line of its own
		 * under the title: the fields below share one line. Read only by that
		 * layout.
		 */
		besideTitle?: boolean;
	}

	export type DataTableColumns<T> = NonEmpty<Column<T>>;
</script>

<script lang="ts" generics="T">
	import { headingOrder, type ColumnOrder } from '#lib/headingOrder.js';
	import { rowPress, rowTarget } from '#lib/rowTarget.js';
	import Button from '../atoms/Button.svelte';
	import Details from '../atoms/Details.svelte';
	import Link from '../atoms/Link.svelte';
	import Notice from '../atoms/Notice.svelte';
	import EmptyState, { type EmptyStateAction } from '../molecules/EmptyState.svelte';
	import SummaryList, { type SummaryListRow } from '../molecules/SummaryList.svelte';

	interface RowActions<T> {
		label: string;
		/**
		 * Rendered once into each of the two trees, so anything it assigns
		 * an id to folds the view discriminator into that id -- see
		 * `DataTableView`.
		 */
		content: Snippet<[row: T, view: DataTableView]>;
		/**
		 * The column holds one control, the row's own button: its heading and
		 * its cells sit at the row's inline end, so the controls of every row
		 * stand in one line down the table (#3034). On a `compact` card it
		 * stands at the end of the title's line, not at the card's foot.
		 */
		isAtEnd?: boolean;
	}

	interface Properties<T> {
		columns: DataTableColumns<T>;
		rows: T[];
		/**
		 * Turns each row into a destination, reached from the FIRST
		 * column's cell only -- one link per row, named by that column's
		 * `accessor(row)`, in the `<table>` and in the record view alike.
		 * The Clients route states the same rule from the caller's side;
		 * it belongs here, where every caller can read it.
		 *
		 * What it does to the other per-column seams on that first column
		 * (#905): `datetimeAccessor` is still honored -- a `<time>` wraps
		 * the link -- while `content` is not rendered at all, the link
		 * winning over it. Each property's own comment above says so.
		 */
		rowHref?: (row: T) => string;
		/**
		 * The row link's accessible name, where its visible text alone does
		 * not tell two rows apart: two Invoices of one Client. The caller
		 * adds the fact only for a row another loaded row matches, so every
		 * cell is still heard and a list of links tells the rows apart. It
		 * starts with the visible text, so a person who says what she sees
		 * still reaches it (WCAG 2.5.3, Label in Name).
		 */
		rowLinkLabel?: (row: T) => string;
		/**
		 * An id for each row, so a link can land on one (#2240). It names
		 * the view, since both trees are always in the DOM (#666), and the
		 * row takes `tabindex="-1"` so the caller can move focus to it.
		 */
		rowId?: (row: T, view: DataTableView) => string;
		rowActions?: RowActions<T>;
		hasMore?: boolean;
		onLoadMore?: () => void;
		isLoadingMore?: boolean;
		loadMoreError?: string;
		/**
		 * What an empty list shows (#2015): the `EmptyState` line, drawn in
		 * place of the whole table, so no header row stands over a list with
		 * nothing in it. `emptyAction` is the one action that makes the first
		 * row, where the screen has one that is not already beside the list.
		 */
		emptyMessage: string;
		emptyAction?: EmptyStateAction;
		/**
		 * False where the list's own live result line (`FilterBar`'s status,
		 * hidden from sight while the list is empty) says `emptyMessage`
		 * word for word: the line is then read there and drawn here, never
		 * heard twice (`EmptyState`'s `isMessageSpoken`).
		 */
		isEmptyMessageSpoken?: boolean;
		/**
		 * Wraps the whole table in a closed-by-default `Details` (#1520),
		 * named by this string -- the Client portal's own placement for the
		 * activity ledger (brief.md's #433 amendment: "behind a closed
		 * disclosure in the Client portal"). Absent everywhere else this
		 * component is used today (the hub feed and the staff Engagement
		 * page render it open, per the same amendment's "sits low on the
		 * page").
		 */
		disclosure?: string;
		/**
		 * How the table's columns take their widths (#2038). `content`, the
		 * default, is the shrink-to-fit #542 chose: each column as wide as
		 * its longest value, so a table stops where its columns are
		 * satisfied. `even` gives every column an equal share of one width
		 * the content does not decide, for sibling tables of the same
		 * columns read one under the next -- the portal's three Invoice
		 * sections -- so a column starts at the same place in each (Law of
		 * Similarity). `one-line` is for a list a reader filters again and
		 * again (the Clients and Invoices lists, whose columns moved sideways
		 * with every result under `content`): every column but the one marked
		 * `grows` keeps its longest value on one line, that one holds its
		 * track, and the table stops where its columns are satisfied, never
		 * stretched across a wide frame, so a row's facts stay together. It
		 * changes the table only; the record view is already one card width.
		 */
		columnWidths?: 'content' | 'even' | 'one-line';
		/**
		 * The table takes the frame's whole width, the columns sharing what its
		 * values leave (#3034): for a table that stands under a strip of figures
		 * as wide as its section, so both end at one edge. A section's frame is
		 * already its own width, never the window's.
		 */
		isFilling?: boolean;
		/**
		 * How a record is drawn when the frame is too narrow for the table.
		 * `list`, the default, is the card of labeled rows. `compact` is for a
		 * list a reader scans for one record among many: the first column as the
		 * title, the next column on a line of its own, and the rest on one
		 * line with no stacked labels (each label is kept for a screen reader).
		 */
		recordLayout?: 'list' | 'compact';
		/**
		 * How the records sit in the room the frame has. `auto`, the default,
		 * is cards at the reading measure, two to a line where the frame holds
		 * two. `fill` lets each card take its share of the whole frame, in as
		 * many columns as hold 38ch. `one` is one card to a line at every
		 * width, for a list read in time order, down and never across.
		 */
		recordColumns?: 'auto' | 'fill' | 'one';
		/**
		 * What the table is, in a few words a screen reader reads on reaching
		 * it, never drawn: a visually hidden `<caption>`, and the same words
		 * as the record view's accessible name, since that view is the
		 * tree shown when the table is not. It names the table's purpose
		 * ("Clients") and never repeats a count the page's own status line
		 * carries, or a screen reader hears the count twice. It earns its
		 * place beside the page's heading because a screen reader lists a
		 * page's tables by name, and the record view needs a name for its
		 * group.
		 */
		caption?: string;
		/**
		 * The id of the element that says what the table holds right now (a
		 * list's result line, "Showing 30 Clients, soonest due first."), so a
		 * screen reader reads the count and the order on reaching the table.
		 * Set on the `<table>` and on the record view's group.
		 */
		describedBy?: string;
		/**
		 * Whether the first column's cells are row headers
		 * (`<th scope="row">`), so a screen reader that lands on a cell in
		 * any column hears whose row it is. The first column is the row's
		 * identity: it is the one `rowHref` links, and the record view's
		 * title. On by default; a table whose first column is not what names
		 * its rows turns it off. Drawn exactly as a `<td>` is.
		 */
		hasRowHeader?: boolean;
		/**
		 * Whether a newer page of rows is on its way while these stay on
		 * screen, so a filter change does not blank the list. Set as
		 * `aria-busy` on the table and on the record view's group.
		 */
		isBusy?: boolean;
		/**
		 * Draws a heading over each run of consecutive rows that share a key
		 * (the Schedule's days). Rows are never reordered or regrouped: a key
		 * that comes back after another one is a second heading, and a run
		 * that continues onto a later page stays under its one heading. In
		 * the table each run is its own `<tbody>` opened by a heading row,
		 * one `<th scope="rowgroup">` across every column at the row height;
		 * in the record view the heading sits above its cards. Absent, the
		 * table is one `<tbody>` and nothing is drawn.
		 */
		rowGroup?: (row: T) => { key: string; label: string };
		/**
		 * The column the rows are in order by, named by its `label`, and which
		 * way (#2869): `aria-sort` on that column's header and nowhere else.
		 * With `sortOrders` and `onSort`, a heading whose column has an order
		 * to move to is also a button (#2955); the bar's Order select stays,
		 * as the cards' only control.
		 */
		orderedBy?: { column: string; direction: 'ascending' | 'descending' };
		/**
		 * The orders each column can be read in (#2955), the first listed for a
		 * column being what a press on its heading asks for. A column with none
		 * has a plain heading; the sorted column with none to move to keeps its
		 * button, unavailable, so focus is not lost when a press lands on it.
		 */
		sortOrders?: readonly ColumnOrder[];
		/**
		 * Called with the order a press on a heading asks for: the value the
		 * bar's Order select holds for that order.
		 */
		onSort?: (order: string) => void;
		/**
		 * The heading level of a group's heading in the record view, which
		 * only the page can know. The table's own heading row is a row group
		 * header and has no level.
		 */
		groupHeadingLevel?: 2 | 3;
		/**
		 * What a row opens beneath itself (a form for the row it changes): drawn
		 * straight under that row's `<tr>` as one full-width row, and straight
		 * under its card in the record view, only for a row `isOpen` says is
		 * open. Rendered into both trees like `rowActions`, so the caller
		 * scopes any id by `view`.
		 */
		rowDetail?: {
			isOpen: (row: T) => boolean;
			content: Snippet<[row: T, view: DataTableView]>;
			/**
			 * Makes a press anywhere on a row, or on its card, open and close
			 * its detail (#3034), a pointer convenience on top of the row's own
			 * control, which the caller draws in `rowActions` and which is the
			 * keyboard's and a screen reader's way to the same thing. A press on
			 * a control, at the end of a drag or in a selection is not one.
			 */
			onToggle?: (row: T) => void;
			/**
			 * Draws the detail on a tinted ground, for a detail that is the
			 * row's own facts and acts and not a form that replaces it.
			 */
			isTinted?: boolean;
		};
	}

	let {
		columns,
		rows,
		rowHref,
		rowLinkLabel,
		rowId,
		rowActions,
		hasMore = false,
		onLoadMore,
		isLoadingMore = false,
		loadMoreError,
		disclosure,
		emptyMessage,
		emptyAction,
		isEmptyMessageSpoken = true,
		columnWidths = 'content',
		isFilling = false,
		recordLayout = 'list',
		recordColumns = 'auto',
		caption,
		describedBy,
		hasRowHeader = true,
		isBusy = false,
		rowGroup,
		orderedBy,
		sortOrders,
		onSort,
		groupHeadingLevel = 2,
		rowDetail
	}: Properties<T> = $props();

	interface Entry<T> {
		row: T;
		index: number;
		opensGroup: boolean;
	}

	interface Group<T> {
		start: number;
		key?: string;
		label?: string;
		entries: Entry<T>[];
	}

	/*
	 * Runs of consecutive rows with the same key, each row keeping its place
	 * in `rows`. Without `rowGroup` the rows are one run with no heading.
	 */
	const groups = $derived.by(() => {
		const runs: Group<T>[] = [];
		for (const [index, row] of rows.entries()) {
			const group = rowGroup?.(row);
			let run = runs.at(-1);
			if (!run || (group && group.key !== run.key)) {
				run = { start: index, key: group?.key, label: group?.label, entries: [] };
				runs.push(run);
			}
			run.entries.push({ row, index, opensGroup: group !== undefined && run.entries.length === 0 });
		}
		return runs;
	});

	/*
	 * Where focus goes after "Load more" (#2105): to the first row it
	 * added, in whichever tree is displayed. Left alone, focus stays on
	 * the button, and when the last page removes the button it falls to
	 * the document, so the next Tab starts again at the top of the page.
	 * A row is not a control, so it takes `tabindex="-1"` only when it is
	 * focused this way, and Tab moves on from it through the rows'
	 * own links.
	 */
	let frame = $state<HTMLElement>();
	let firstNewRowIndex = $state<number>();

	function loadMore() {
		firstNewRowIndex = rows.length;
		onLoadMore?.();
	}

	$effect(() => {
		if (firstNewRowIndex === undefined || isLoadingMore) return;
		const index = firstNewRowIndex;
		// Until the rows arrive, or the load says it failed.
		if (rows.length <= index) {
			if (loadMoreError) firstNewRowIndex = undefined;
			return;
		}
		firstNewRowIndex = undefined;
		// Both trees hold the row; the container query displays one.
		const at = `[data-row-index="${CSS.escape(String(index))}"]`;
		const candidates = frame!.querySelectorAll<HTMLElement>(
			`.table-view > tbody > tr${at}, .record-view > .record${at}`
		);
		for (const candidate of candidates) {
			if (!candidate.checkVisibility()) continue;
			candidate.setAttribute('tabindex', '-1');
			candidate.focus();
		}
	});

	/*
	 * Which of the two trees the container query is drawing. A row's detail
	 * (a form) is rendered into that one only, so the hidden tree never holds
	 * a second copy of its controls. Read from the table's own `display`
	 * whenever its size changes, which it does when the query swaps trees.
	 */
	let shownView = $state<DataTableView>('table');

	function trackShownView(table: HTMLElement) {
		const read = () => {
			const view = getComputedStyle(table).display === 'none' ? 'record' : 'table';
			if (view !== shownView) shownView = view;
		};
		read();
		// The frame, which is always laid out: a table that starts hidden gives
		// its own observer no first callback. The read waits a frame, because
		// drawing the detail resizes the frame being observed.
		let pendingFrame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(pendingFrame);
			pendingFrame = requestAnimationFrame(read);
		});
		observer.observe(table.parentElement as HTMLElement);
		return () => {
			cancelAnimationFrame(pendingFrame);
			observer.disconnect();
		};
	}

	/*
	 * Whether a given cell actually renders its column's snippet (#740),
	 * spent as a class on the `<td>` so the cell's geometry follows from
	 * the COLUMN rather than from a class name the caller's markup had to
	 * carry. `columnIndex === 0 && rowHref` is the documented refusal on
	 * `Column.content`: the row link wins there and the cell is one line
	 * of link text, so it is not a content cell for styling either.
	 *
	 * This restates a condition the `cell` snippet's own `{#if}` chain
	 * writes inline, and that is not an oversight: the inline form is what
	 * narrows `rowHref` and `column.content` from optional to callable for
	 * the compiler, and a call through this function narrows neither. The
	 * two must agree, so a spec asserts the pair together -- a linked
	 * first column renders the link AND takes no content padding -- and
	 * disagreement fails there rather than showing up on screen.
	 */
	function isContentCell(column: Column<T>, columnIndex: number): boolean {
		return Boolean(column.content) && !(columnIndex === 0 && rowHref);
	}

	/*
	 * One record card's rows (#2021, #2022): every column after the
	 * first, which is the card's title, as a `SummaryList` row. The value
	 * text is the column's accessor; what draws is the `cell` snippet,
	 * through the list's `value` snippet below.
	 *
	 * A row whose accessor says nothing is left out (#2022): a card of
	 * twelve rows where four read blank makes the eye search the blanks
	 * for a value. So a `content` column's accessor has to say something
	 * whenever its snippet draws something -- the accessor is what decides
	 * whether the row is there at all.
	 */
	interface RecordRow extends SummaryListRow {
		column: Column<T>;
		columnIndex: number;
	}

	function recordRows(row: T): RecordRow[] {
		return columns
			.map((column, columnIndex) => ({
				label: column.label,
				value: column.accessor(row),
				column,
				columnIndex
			}))
			.filter((field) => field.columnIndex > 0 && field.value.trim() !== '');
	}
</script>

<!--
	One cell's content, rendered by the `<table>` body cell and by the
	record view's `<dd>` alike (#905). It used to be the same `{#if}` chain
	written out twice, which made "the two copies stay in agreement" a
	discipline; a single snippet makes it a structural fact instead.

	The first branch is the row link carrying its column's instant: a
	`<time>` with a `datetime` attribute takes phrasing content, so it
	legally wraps the `<a>`, and the link's href, text and accessible name
	come out identical to the bare-link branch below it. `content` on a
	linked first column is deliberately unreachable -- see `Column.content`.
-->
{#snippet cell(column: Column<T>, columnIndex: number, row: T, view: DataTableView)}
	{#if columnIndex === 0 && rowHref && column.datetimeAccessor}
		<time datetime={column.datetimeAccessor(row)}
			><Link href={rowHref(row)} label={column.accessor(row)} ariaLabel={rowLinkLabel?.(row)} isRowLink /></time
		>
	{:else if columnIndex === 0 && rowHref}
		<Link href={rowHref(row)} label={column.accessor(row)} ariaLabel={rowLinkLabel?.(row)} isRowLink />
	{:else if column.content}
		{@render column.content(row, view)}
	{:else if column.datetimeAccessor}
		<time datetime={column.datetimeAccessor(row)}>{column.accessor(row)}</time>
	{:else}
		{column.accessor(row)}
	{/if}
{/snippet}

{#snippet recordWord(field: { label: string; column: (typeof columns)[number] })}
	{#if field.column.recordLabel}{`${field.column.recordLabel} `}{:else}<span class="visually-hidden">{`${field.label}: `}</span>{/if}
{/snippet}

{#snippet ledgerContent()}
<stack-l class="frame" bind:this={frame}>
	<!-- One empty state, not one per tree (#2015): the container query
	     below picks which tree shows, and both would draw it. An empty
	     message draws nothing: the portal's owed list says nothing when
	     the total above it has said it all (#982). -->
	{#if rows.length === 0}
		{#if emptyMessage}
			<EmptyState message={emptyMessage} action={emptyAction} isMessageSpoken={isEmptyMessageSpoken} />
		{/if}
	{:else}
		<table
			class="table-view"
			aria-describedby={describedBy}
			aria-busy={isBusy}
			class:even={columnWidths === 'even'}
			class:one-line={columnWidths === 'one-line'}
			class:filling={isFilling}
			class:has-wrapping-column={columns.some((column) => column.wraps)}
			{@attach rowDetail ? trackShownView : undefined}
		>
			{#if caption}
				<caption class="visually-hidden">{caption}</caption>
			{/if}
			<thead>
				<tr>
					{#each columns as column (column.label)}
						{@const isSortable = Boolean(onSort && sortOrders?.some((entry) => entry.column === column.label))}
						{@const next = isSortable ? headingOrder(sortOrders!, orderedBy, column.label) : undefined}
						<th
							scope="col"
							aria-sort={orderedBy?.column === column.label ? orderedBy.direction : undefined}
							class:numeric={column.numeric}
							class:wraps={column.wraps}
							class:grows={column.grows}
							class:tracked={column.track !== undefined}
							style:--column-track={column.track}
							>{#if isSortable}
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a column heading's sort button takes the header's own type and no chrome (MOJ sortable table, #2955); Button has no such variant and this is its one user -->
								<button
									type="button"
									class="sort"
									class:ordered={orderedBy?.column === column.label}
									class:descending={orderedBy?.column === column.label && orderedBy.direction === 'descending'}
									aria-disabled={next === undefined || isBusy ? 'true' : undefined}
									onclick={() => {
										if (next !== undefined && !isBusy) onSort!(next);
									}}
									>{column.label}<span class="arrow" aria-hidden="true"></span></button
								>
							{:else}{column.label}{/if}</th
						>
					{/each}
					{#if rowActions}
						<!-- `actions` names the column of this table's own controls for
						     the floor check's table-fit measurement (#1981, `floor.ts`);
						     no rule here selects it. -->
						<th scope="col" class="actions" class:at-end={rowActions.isAtEnd}>{rowActions.label}</th>
					{/if}
				</tr>
			</thead>
			{#each groups as group (group.start)}
			<tbody>
				{#if group.label !== undefined}
					<tr class="group-heading">
						<th scope="rowgroup" colspan={columns.length + (rowActions ? 1 : 0)}>{group.label}</th>
					</tr>
				{/if}
				{#each group.entries as { row, index, opensGroup } (index)}
					<tr
						id={rowId?.(row, 'table')}
						tabindex={rowId ? -1 : undefined}
						data-row-index={index}
						class:opens-group={opensGroup}
						class:row-target={rowHref || rowDetail?.onToggle}
						{@attach rowHref ? rowTarget : undefined}
						{@attach rowDetail?.onToggle ? rowPress(() => rowDetail.onToggle!(row)) : undefined}
					>
						{#each columns as column, columnIndex (column.label)}
							<!-- `content` has no counterpart on the record view's
							     own `<dd>` below, and that asymmetry is deliberate:
							     all it turns on is `td.content`'s vertical padding,
							     which a `<dd>` already carries for every cell. -->
							<svelte:element
								this={columnIndex === 0 && hasRowHeader ? 'th' : 'td'}
								scope={columnIndex === 0 && hasRowHeader ? 'row' : undefined}
								class:numeric={column.numeric}
								class:meta={column.variant === 'meta'}
								class:variant-body={column.variant === 'body'}
								class:muted={column.variant === 'muted'}
								class:content={isContentCell(column, columnIndex)}
								class:wraps={column.wraps}
								class:grows={column.grows}
							>
								{@render cell(column, columnIndex, row, 'table')}
							</svelte:element>
						{/each}
						{#if rowActions}
							<td class="actions" class:at-end={rowActions.isAtEnd}>
								{@render rowActions.content(row, 'table')}
							</td>
						{/if}
					</tr>
					{#if rowDetail?.isOpen(row) && shownView === 'table'}
						<tr class="row-detail" class:tinted={rowDetail.isTinted}>
							<td colspan={columns.length + (rowActions ? 1 : 0)}>
								{@render rowDetail.content(row, 'table')}
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
			{/each}
		</table>

		<!--
			The record view (#508, ADR-0024): the same columns/rows, one <dl> per
			record instead of one row of a shared column grid, for the container
			widths too narrow to hold the table without scrolling the whole
			document sideways. Generated from the same Column config as the
			<table> above, so no route ever hand-authors this second tree.
		-->
		<!-- A plain div, not <stack-l>: an unregistered custom element toggled
		     between display:block and display:none by this same @container
		     rule (below) never actually hid, in both the browser this was
		     built against and the test suite -- a real div doesn't have that
		     failure mode. -->
		<div class="record-view" class:fill={recordColumns === 'fill'} class:one={recordColumns === 'one'} role={caption ? 'group' : undefined} aria-label={caption} aria-describedby={describedBy} aria-busy={isBusy}>
			{#each groups as group (group.start)}
			{#if group.label !== undefined}
				<svelte:element this={`h${groupHeadingLevel}`} class="group-title">{group.label}</svelte:element>
			{/if}
			{#each group.entries as { row, index } (index)}
				<!-- Each record is a card (#2022): its first column as the
				     title, the thing a reader finds a record by (Serial
				     Position), the rest as `SummaryList` rows (#2021), and its
				     actions at the foot. The title is a block on the
				     subheading step, not a heading: this component cannot
				     know the level its page needs, and the title is often the
				     row's link, which the `Heading` atom does not hold. -->
				{@const fields = recordRows(row)}
				{@const isCompact = recordLayout === 'compact'}
				{@const beside = isCompact ? fields.filter((field) => field.column.besideTitle) : []}
				{@const below = isCompact ? fields.filter((field) => !field.column.besideTitle) : fields}
				{@const isActionAtHead = isCompact && rowActions?.isAtEnd === true}
				<!-- The tabindex is only ever -1, which the check cannot see
				     through the condition. -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div
					class="record"
					class:row-target={rowHref || rowDetail?.onToggle}
					id={rowId?.(row, 'record')}
					tabindex={rowId ? -1 : undefined}
					data-row-index={index}
					{@attach rowHref ? rowTarget : undefined}
					{@attach rowDetail?.onToggle ? rowPress(() => rowDetail.onToggle!(row)) : undefined}
				>
					{#if beside.length > 0 || isActionAtHead}
						<div class="record-head">
							<div class="record-head-lead">
								<div class="record-title">{@render cell(columns[0], 0, row, 'record')}</div>
								{#each beside as field (field.label)}
									<span>{@render recordWord(field)}{@render cell(field.column, field.columnIndex, row, 'record')}</span>
								{/each}
							</div>
							{#if isActionAtHead}
								<span class="record-actions record-head-end">{@render rowActions!.content(row, 'record')}</span>
							{/if}
						</div>
					{:else}
						<div class="record-title">{@render cell(columns[0], 0, row, 'record')}</div>
					{/if}
					{#if below.length > 0 && isCompact}
						<!-- The first field is the line under the title; the rest share
						     one line. Each label is read, never drawn, so no stacked
						     labels take the card's height. -->
						{@const view = 'record' as const}
						{@const lead = beside.length > 0 ? undefined : below[0]}
						{@const rest = lead ? below.slice(1) : below}
						{#if lead}
							<div class="compact-lead">
								{@render recordWord(lead)}{@render cell(lead.column, lead.columnIndex, row, view)}
							</div>
						{/if}
						{#if rest.length > 0}
							<div class="compact-meta">
								{#each rest as field, index (field.label)}
									<!-- The dot hangs in the gap before its field, so a field that
									     starts a line takes its dot past the line's start, where it is
									     clipped: no line starts or ends on one. -->
									<span class="compact-field">
										{#if index > 0}<span class="compact-separator" aria-hidden="true">·</span>{/if}<span class="compact-value">{@render recordWord(field)}{@render cell(field.column, field.columnIndex, row, view)}</span>
									</span>
								{/each}
							</div>
						{/if}
					{:else if below.length > 0}
						<SummaryList rows={below}>
							{#snippet value(field)}
								<!-- Neither `variant-body` nor `content` is written
								     here, and for one reason: each would name a rule
								     that overrides nothing in this tree. See the
								     mirror block in the style below. -->
								<span
									class="cell"
									class:numeric={field.column.numeric}
									class:meta={field.column.variant === 'meta'}
									class:muted={field.column.variant === 'muted'}
									>{@render cell(field.column, field.columnIndex, row, 'record')}</span
								>
							{/snippet}
						</SummaryList>
					{/if}
					{#if rowActions && !isActionAtHead}
						<!-- The actions are the card's own, not one more key and
						     value: GOV.UK's summary card puts them in its frame. -->
						<cluster-l class="record-actions" space="var(--space-related)" align="center">
							{@render rowActions.content(row, 'record')}
						</cluster-l>
					{/if}
				</div>
				{#if rowDetail?.isOpen(row) && shownView === 'record'}
					<div class="record-detail" class:tinted={rowDetail.isTinted}>{@render rowDetail.content(row, 'record')}</div>
				{/if}
			{/each}
			{/each}
		</div>
	{/if}

	{#if loadMoreError}
		<Notice variant="error" message={loadMoreError} />
	{/if}

	{#if hasMore && onLoadMore}
		<Button
			label={loadMoreError ? 'Try again' : 'Load more'}
			variant="secondary"
			loading={isLoadingMore}
			onClick={loadMore}
		/>
	{/if}
</stack-l>
{/snippet}

{#if disclosure}
	<Details summary={disclosure}>
		{@render ledgerContent()}
	</Details>
{:else}
	{@render ledgerContent()}
{/if}

<style>
	@layer components {
		/* The frame is a container, so the switch below reads the room
		   DataTable's own wrapper has rather than the room the window has.
		   Named for the same reason StaffTopBar names its own (#540): body
		   is a containment context too, and an unnamed query that lost this
		   declaration would silently resolve against the page instead. */
		.frame {
			container: data-table / inline-size;
			--outer-text-size: var(--text-body-size);
		}

		/* The body size the page resolved where the frame sits (#2983; #544
		   before it). A `cqi` resolves against the nearest ANCESTOR
		   container, so `.frame` cannot answer its own, and re-resolving
		   inside it gave a cell 17.17px beside a facts row's 17.9. The four
		   steps that share the body size take the frame's registered length
		   (properties.css), so a cell, a record view's `<dd>` and any text
		   inside carry the page's px; the frame's own width never decides it. */
		.frame > :global(*) {
			--text-body-size: var(--outer-text-size);
			--text-body-sm-size: var(--outer-text-size);
			--text-label-size: var(--outer-text-size);
			--text-meta-size: var(--outer-text-size);
			font-size: var(--text-body-size);
		}

		/* No inline size at all, which is the whole of #542's answer: a
		   table with an auto width shrink-to-fits by the CSS table
		   algorithm -- max(min-content, min(max-content, available)) -- so
		   it grows with its columns and stops when they are satisfied. The
		   `inline-size: 100%` that used to sit here made every pixel past
		   that land inside a cell instead: measured on the drag surface,
		   the six-column demo's Email column reached 998px at 3151px
		   available for an address that fits in 184px, and reading one row
		   meant crossing the whole screen. Deleting the declaration writes
		   no width, so there is nothing here for a person to have picked
		   off a screen (ADR-0024). The table stays at the inline start
		   because that is where a table with no alignment CSS goes, and a
		   table's first column is what the eye scans down; a general rule
		   for leftover space is #543's, and a table that authors no
		   alignment inherits whatever that decides. */
		/* Below this component's own floor the two trees read the same two
		   properties the floor's query reads (#2063), so a route can lower
		   a table's floor as well as raise it. See the floor comment. */
		.table-view {
			display: var(--data-table-table-display, none);
			border-collapse: collapse;
			/* The frame is a column flex container now (ADR-0039), which
			   stretches its items across the inline axis -- and stretching
			   is exactly the `inline-size: 100%` the paragraph above says
			   #542 deleted, arriving by another route. `start` hands the
			   table back its own shrink-to-fit width, so it still stops
			   where its columns are satisfied. */
			align-self: start;
		}

		/* `columnWidths="even"` (#2038): `table-layout: fixed` with no
		   column widths shares the table's width equally, whatever the
		   rows hold, so two tables of the same columns line up. The width
		   is the reading width, --measure, and never past the frame: a
		   whole-frame width is #542's row that crosses the screen. */
		.table-view.even {
			inline-size: min(100%, var(--measure));
			table-layout: fixed;
		}

		/* `columnWidths="one-line"` (#2739): the shrink-to-fit width #542
		   chose, so the table stops where its columns are satisfied and a
		   wide frame leaves its room after the table, not between a name and
		   its amount. Every column but `grows` keeps its value on one line;
		   that one is as wide as its track or its longest value on one line,
		   whichever is wider, so the columns after it start at one place in
		   every filter state, and it alone wraps, only where the frame runs
		   out. The track is an empty grid in the header cell, whose
		   `minmax(0, track)` counts toward the column's one-line width and
		   not its least one: a width set on the cell itself would replace the
		   one-line width (a two-word name wrapped beside an empty frame), and
		   a least width would push the table past a narrow frame. The track
		   is the whole cell's width, so the grid is the track less the cell's
		   inline padding. */
		.table-view.one-line :is(th, td):not(.grows) {
			white-space: nowrap;
		}

		.table-view.one-line {
			--data-table-cell-inset: var(--space-2);
		}

		.table-view.filling {
			inline-size: 100%;
		}

		.table-view.one-line th.grows::after {
			--grows-padding: calc(2 * var(--data-table-cell-inset));

			content: '';
			display: grid;
			grid-template-columns: minmax(0, calc(var(--column-track, 0ch) - var(--grows-padding)));
		}

		.table-view.one-line th.grows:first-child::after {
			--grows-padding: var(--data-table-cell-inset);
		}

		.table-view.one-line thead th.tracked:not(.grows) {
			min-inline-size: var(--column-track);
		}

		/* Rows that are about to be replaced (`isBusy`) dim a little, so a
		   filter that has been applied is seen to be working before its result
		   lands. They stay readable and in place; no delay, no animation. */
		.table-view[aria-busy='true'],
		.record-view[aria-busy='true'] {
			opacity: 0.6;
		}

		.table-view.one-line :is(th, td) {
			max-inline-size: none;
		}

		/* A table with a wrapping column (#2091). The auto table layout
		   shares the room between a column's one-word width and its
		   one-line width in proportion to the gap between the two, so
		   without this every column gave up width together and a date
		   wrapped beside a sentence. A cell that cannot wrap has no gap,
		   so the wrapping column, the only one left with one, takes all of
		   the shortfall, and the table still stops where its columns are
		   satisfied (#542). A caller's snippet cell is left to wrap: it
		   may be more than one line by design (#264). It and a row's
		   controls (#1981) wrap between words, never inside one:
		   `anywhere` below let "Change" break into "Chang" and "e", and a
		   Paid Badge into "Pa" and "id" (#2241). */
		.has-wrapping-column :is(th, td):not(.wraps, .content, .actions) {
			white-space: nowrap;
		}

		.has-wrapping-column :is(.actions, .content) {
			overflow-wrap: normal;
		}

		/* Before the floor's query, which overrides it at the same
		   specificity by coming later. */
		.record-view {
			display: var(--data-table-records-display, grid);
			grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(36 * var(--digit-width))), 1fr));
			gap: var(--space-group);
			align-items: start;
		}

		.record-view:has(:is(.compact-lead, .compact-meta)) {
			gap: var(--space-related);
		}

		.record-view.fill {
			grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(38 * var(--digit-width))), 1fr));
		}

		.record-view.fill .record {
			max-inline-size: none;
		}

		.record-view.one {
			grid-template-columns: minmax(0, 1fr);
		}

		/* "Compact rows, airy forms": the brief's Density section fixes a
		   table row at 40px and body-sm, so a person scanning fifty Clients
		   sees as many as will fit, and at 44px when any input can tap
		   (#1843) -- `--row-height` in tokens.css makes that switch. The
		   height is set here rather than left to padding because a Skeleton
		   has to reserve exactly this much space before the rows arrive --
		   see Skeleton.layoutShift.svelte.spec.ts. */
		th,
		td {
			block-size: var(--row-height);
			/* A caller whose columns hold more than a window gives them at 1280px
			   sets --data-table-cell-inset on an ancestor to hold its rows to one line. */
			padding: 0 var(--data-table-cell-inset, var(--space-3));
			font-size: var(--text-body-sm-size);
			font-variant-numeric: tabular-nums;
			/* The cells are `body-sm`, so they take `body-sm`'s own line
			   height (ADR-0060: each role keeps its own leading) rather
			   than inheriting `body`'s 1.55 from the frame (#1945). */
			line-height: var(--text-body-sm-leading);
			text-align: start;
			/* The companion to shrink-to-fit above (#542): a cell above the
			   floor never wraps to save room, so max-content is the sum of
			   the longest unbroken value in each column, and one column
			   here is unbounded -- a Client's history renders "Birth
			   Engagement refused: <reason>", and a Practice types that
			   reason. --measure is this repo's existing answer to how wide
			   a run of prose may be and is font-relative, so it is not a
			   width chosen by looking at a screen; it is inert for every
			   bounded column, which is every other column built today.
			   `anywhere` because a pasted URL offers no break opportunity
			   for a ceiling to act on -- the same failure as #530, #548 and
			   #552 -- and unlike `break-word` it lowers the min-content
			   size, so the cap can actually take effect. */
			max-inline-size: var(--measure);
			overflow-wrap: anywhere;
		}

		/* The first column's text starts at the table's edge, so it lines up with
		   the page title and the filter bar above, on every list. */
		:is(th, td):first-child {
			padding-inline-start: 0;
		}

		/* The header row: the page's own ground, so no band is darker or
		   lighter than what the table sits on, with the one hairline the table
		   keeps under it, small semibold labels in the variant tone. A label
		   is never broken inside a word. */
		thead th {
			background-color: var(--color-surface);
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-semibold);
			overflow-wrap: normal;
		}

		/* #2955: a heading that is also a sort button draws as the heading does,
		   with a quiet arrow after the label (before it in a numeric column,
		   whose header ends on the amounts' edge). The arrow is drawn in every
		   state, so a press never changes the cell's width. */
		button.sort {
			display: inline-flex;
			align-items: center;
			gap: var(--space-1);
			block-size: 100%;
			padding: 0;
			border: 0;
			background: none;
			color: inherit;
			font: inherit;
			cursor: pointer;
			text-align: inherit;
			white-space: inherit;
		}

		button.sort .arrow::before {
			content: '\2195';
		}

		button.sort.ordered .arrow::before {
			content: '\2191';
		}

		button.sort.ordered.descending .arrow::before {
			content: '\2193';
		}

		th.numeric button.sort .arrow {
			order: -1;
		}

		button.sort:not([aria-disabled='true']):hover {
			text-decoration: underline;
		}

		button.sort[aria-disabled='true'] {
			cursor: default;
		}

		/* #2839: the header row stays at the top of the window while its
		   table's rows scroll, and leaves with the table. Above the body's
		   positioned boxes (a cell's visually hidden words), on an opaque
		   tint. The hairline is drawn by the cell itself, since a collapsed
		   border stays with the grid. */
		.table-view > thead th {
			position: sticky;
			inset-block-start: 0;
			z-index: 1;
			box-shadow: inset 0 calc(-1 * var(--border-thin)) 0 var(--color-outline-variant);
		}

		/* Two stuck cells meet on a fractional pixel, which each paints only in
		   part, so the rows beneath showed through as a rule. Each cell's tint
		   reaches back over that pixel, above the hairline. */
		.table-view > thead th + th::before {
			content: '';
			position: absolute;
			inset-block: 0 var(--border-thin);
			inset-inline-start: calc(-1 * var(--border-thin));
			inline-size: var(--border-thin);
			background-color: var(--color-surface);
		}

		/* Forced colors drop the shadow, so the rule under the stuck header is
		   a border there, in the system's own text color. */
		@media (forced-colors: active) {
			.table-view > thead th::after {
				content: '';
				position: absolute;
				inset-inline: 0;
				inset-block-end: 0;
				border-block-end: var(--border-thin) solid CanvasText;
			}
		}

		/* WCAG 2.2 Focus Not Obscured: whatever focus lands on in a row -- its
		   link or control by Tab or Shift+Tab -- keeps one row and its hairline
		   clear above it, so it scrolls out from under the stuck header. Only on
		   the table's own targets, so a page whose table is not drawn, and a
		   jump to an anchor elsewhere, keep their own scroll. */
		.table-view > tbody > tr :global(:is(a, button, input, select, textarea, [tabindex])),
		.table-view > tbody > tr[tabindex]:not([id]) {
			scroll-margin-block-start: calc(var(--row-height) + var(--border-thin));
		}

		/* A row that opens a group keeps its heading row clear as well. */
		.table-view > tbody > tr.opens-group :global(:is(a, button, input, select, textarea, [tabindex])),
		.table-view > tbody > tr.opens-group[tabindex] {
			scroll-margin-block-start: calc(2 * var(--row-height) + var(--border-thin));
		}

		/* A group's heading row: the row height, no tint and no rule, so it is never mistaken for the header or a hover. */
		.group-heading th {
			color: var(--color-on-surface);
			font-weight: var(--font-weight-semibold);
		}

		.group-title {
			margin: 0;
			grid-column: 1 / -1;
			color: var(--color-on-surface);
			font-size: var(--text-body-sm-size);
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-body-sm-leading);
		}

		/* A row's opened detail (a form): the table's whole width, the card
		   grid's whole width, with room above and below it. */
		.row-detail > td {
			block-size: auto;
			max-inline-size: none;
			padding-block: var(--space-group);
			overflow-wrap: normal;
		}

		.record-detail {
			grid-column: 1 / -1;
			min-inline-size: 0;
			/* Closer to its card than the cards are to each other. */
			margin-block-start: calc(var(--space-related) - var(--space-group));
		}

		.row-detail.tinted > td,
		.record-detail.tinted {
			padding: var(--space-4);
			background-color: var(--color-surface-container);
		}

		.actions.at-end {
			text-align: end;
		}

		.group-title:not(:first-child) {
			margin-block-start: var(--space-related);
		}

		/* A row hover tint, never the only cue for anything. A row with a
		   link is a click target as a whole (#2888): the pointer says so, and
		   the row's own controls, which are not part of it, say they are not. */
		tbody tr:not(.group-heading, .row-detail):hover > :is(td, th) {
			background-color: var(--color-surface-container);
		}

		.row-target {
			cursor: pointer;
		}

		.row-target :is(td.actions, .record-actions) {
			cursor: default;
		}

		.record.row-target:hover:not(:has(.record-actions:hover)) {
			background-color: var(--color-surface-container-high);
		}

		/* A row header is a body cell that happens to be a `<th>`: it
		   reads as a `<td>` does, so every `td.…` rule below is written
		   for both. */
		th[scope='row'] {
			font-weight: var(--font-weight-normal);
		}

		/* A numeric column's header moves with its body cells (#509) --
		   both carry the same class off the same Column, so they can never
		   drift apart the way two separately-set rules could. */
		th.numeric,
		td.numeric {
			text-align: end;
			font-variant-numeric: tabular-nums;
		}

		/* The activity ledger's three body-cell treatments (brief.md's
		   #433 amendment). Body-only, unlike .numeric above: the header
		   keeps this table's one heading style regardless of what a
		   column's values look like.

		   `nowrap` is the brief's "a fixed date column" (#1945): the date
		   holds one line and the event beside it takes the wrap. A meta
		   value is a date or a date range, never a Practice's prose, so its
		   one line is short and bounded -- the longest built today is an
		   on-call window, "Oct 1, 2026 – Nov 1, 2026". The record view's
		   `dd.meta` below does not take it: a `<dd>` at 320px has to wrap. */
		:is(td, th[scope='row']).meta {
			font-size: var(--text-meta-size);
			font-weight: var(--text-meta-weight);
			line-height: var(--text-meta-leading);
			letter-spacing: var(--text-meta-tracking);
			font-variant-numeric: tabular-nums;
			white-space: nowrap;
		}

		:is(td, th[scope='row']).variant-body {
			font-size: var(--text-body-size);
			line-height: var(--text-body-leading);
		}

		:is(td, th[scope='row']).muted {
			color: var(--color-on-surface-muted);
		}

		/* A cell rendering a caller's snippet, which is the one cell that
		   can be more than a single line (#264, #740). What it needs is
		   vertical room INSIDE the cell: `th, td` above writes
		   `padding: 0 var(--space-3)`, so a three-line rollup measured
		   75.2px tall in a 75.2px row -- every line touching the row rule
		   above or below it.

		   It does NOT need a height override. A table cell's `block-size`
		   is a MINIMUM, not a ceiling (CSS 2.1 17.5.3: the row is the
		   greater of the specified height and the content's), so the
		   2.5rem the brief's Density section fixes has always let a taller
		   cell grow -- measured, not assumed. Two rules used to say
		   otherwise here, keyed on `.rollup-list`, a class only the Clients
		   route's own snippet carried and nothing on `Column<T>` ever
		   mentioned; both overrode nothing, and the `:global` that reached
		   for that class leaked its list treatment app-wide from a
		   component that never renders it. The treatment moved to the
		   route that writes the markup, where its own scope holds it.

		   The padding is what the row leaves around ONE line, split over
		   the two edges, not a spacing step. It lands inside the row
		   (`box-sizing: border-box`, reset.css), so a one-line content
		   cell -- the Clients list's Portal invite column is one -- must
		   still fit `--row-height` or every row in the table grows and
		   Skeleton stops reserving the right space. A spacing step cannot
		   promise that: the step, `body-sm` and the line height move on
		   the ramp at different rates, so a fixed `--space-1` fitted until
		   the 16px type floors (ADR-0060, #1943) and then pushed a one-line
		   row to 42.8px at the ramp's ceiling, over the row above a frame
		   of about 1430px (#1945). Derived from `1lh`, one line plus the
		   padding and the rule IS the row at every width and at every
		   `--row-height` (40px, or 44px where an input can tap), and a
		   cell of more lines keeps that same gap from the rule above and
		   below it (about 7px at the floor, 5px at the ceiling). Rounded
		   down to a whole pixel, the hairline's own unit: Chromium lays a
		   box out in 1/64px steps and rounds the half up, and the 5.1px
		   the ceiling leaves came out at 5.109px, a 40.02px row.

		   No counterpart for the record view's `<dd>`: it carries
		   `padding-block` for EVERY cell already (below) and sets no
		   height at all, so a rule there would override nothing. */
		:is(td, th[scope='row']).content {
			padding-block: round(
				down,
				calc((var(--row-height) - var(--border-thin) - 1lh) / 2),
				var(--border-thin)
			);
		}

		/* A content cell that holds a link or a button drops that padding
		   (#1843). The target takes `--row-height` as its floor, so the
		   padding would make the row taller than its targets, and the
		   target's own box already keeps its words off the row rule. The
		   Clients list's "Blocked email addresses" link is this case. */
		:is(td, th[scope='row']).content:has(:global(a), :global(button)) {
			padding-block: 0;
		}

		/* Unavoidable (#564): a <table> and one <dl> per record are
		   different DOM trees, not the same content laid out differently
		   -- a <table>'s row-and-column binding is structural, so no
		   intrinsic CSS mechanism (grid areas, flex-wrap, a fluid track
		   list) turns one into the other. Every Layout's own case against
		   container queries ("circuit breakers... I'd sooner not have
		   them anywhere I know they're not needed", #520) is about
		   REARRANGING content that stays one tree; this is the
		   documented exception, picking which of two trees renders.

		   The content floor, re-measured 2026-09-01 in the canonical
		   environment (#564): the previous 46rem (736px) was measured
		   with `overflow-wrap: anywhere` live on td/th, so the sweep
		   watched the cells rescue themselves by breaking mid-word
		   instead of watching when the table actually stopped fitting --
		   it never found a break, and 736px went in with a margin nobody
		   could verify. 48rem (768px), swept with wrapping neutralized on
		   the machine that measured it, held there but read as
		   insufficient on CI's own runner: the same font bytes rasterize
		   wider on CI's Linux/Chromium, so Staff's Members table (Name,
		   Email address, Roles, Employment type, Works from, plus its Actions
		   column of three buttons) -- the widest DataTable built today --
		   needs 780px, not 768px, to stop overflowing
		   /style-guide/data-table's own demo of that exact shape. 48.75rem
		   is that fixed point, measured in CI's own Linux/Chromium, the
		   one named environment a floor's minimality is judged against
		   (GLOSSARY.md's Content floor entry), with no margin added beyond
		   it. It is the frame's own inline size that is measured, never
		   the viewport (ADR-0024). A future table wider than this floor
		   moves it.

		   Re-measured 2026-10-25 (#1943), when the type floors moved to
		   16px (ADR-0060): the same demo needed 876px at 868px in CI's
		   Linux/Chromium. 55rem (880px) is the next step that holds there,
		   with no margin added beyond it.

		   Not raised by #1945, measured 2026-10-25 on every route's
		   fixture on the drag surface. At the 16px floors a table whose
		   cells wrap to more lines than at the old floors shows its records
		   instead, the founder's answer on #1945. Swept from 880px to 2560px
		   at both type ramps, a table's cells stop wrapping more at the
		   width its own natural (max-content) width fits, and no sooner:
		   that width is the table's content floor. It runs from under 880px
		   (the Billing screen, the portal's tables, a Client's first table)
		   to 2988px in CI (the Clients list), so one floor here would have to
		   be 2988px and would put every table that fits into its records on
		   every screen. So this floor stays the least any table needs, and
		   a route whose table needs more sets its own floor on these two
		   properties from its own containment context: below its floor,
		   `--data-table-table-display: none` and
		   `--data-table-records-display: grid`; at it, `table` and
		   `none`, or nothing, which is these defaults. Each such floor is
		   checked against its route's own fixture by
		   `route-continuum.svelte.spec.ts`.

		   Since #1981 a route's floor is measured on its fixture's typical
		   pilot screen, not its hostile one -- the founder's answer of
		   2026-10-25: a very long name or address wraps one more line, and
		   it does not change the layout. The 2988px above was the hostile
		   Clients list's; each route's own comment has its typical
		   number. This floor is measured on the style-guide demo and stays
		   as it is.

		   Since #2063 a route can set a floor LOWER than this one, with
		   the same two properties: the base rules above and below read
		   them too, so a route that sets `table` and `none` from its own
		   floor shows its table under 55rem. The hub's activity feed is
		   the first: three short columns, in a primary column of about
		   840px at a 1280px window. */
		@container data-table (min-width: 55rem) {
			.table-view {
				display: var(--data-table-table-display, table);
			}

			.record-view {
				display: var(--data-table-records-display, none);
			}
		}

		/* One `SummaryList` per record (#508, ADR-0024, #2021) rather than
		   a mangled <table>, which strips table semantics in Safari and
		   Firefox. The list owns what this view used to write for itself:
		   the shrinkable value track (#1851, a row action's `<select>`;
		   #542, a pasted URL), and one rule per row.

		   Each record is the brief's card (#2022, Law of Common Region: a
		   record genuinely is a unit): a `surface-container` tint with
		   `--radius-card` and no edge (ADR-0077), drawn around the title and
		   the actions too. The measure that capped the list caps the card, so
		   a card at 1440px is a reading width, not the window's (#1981).
		   Before this, the gap between two records was the same step as
		   the gap inside one, and on Schedule at 320px the eye could not
		   find where one Visit ended. */
		.record {
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			max-inline-size: var(--measure);
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		/* Records are a group from the next, so the group step (#2020):
		   28px at the floor, never the field step inside one. */
		/* A row a link lands on (#2240) clears the top bar, as a record
		   page's section does, and draws a Link's ring when focused. */
		tr[id],
		.record[id] {
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		tr[id]:focus-visible,
		.record[id]:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		/* The card's title: the subheading step, the brief's "card and
		   group titles". `anywhere` because a first column can be a
		   Practice's own words, a pasted URL included (#530). */
		.record-title {
			min-inline-size: 0;
			font-size: var(--text-subheading-size);
			font-weight: var(--text-subheading-weight);
			line-height: var(--text-subheading-leading);
			letter-spacing: var(--text-subheading-tracking);
			overflow-wrap: anywhere;
		}

		/* The compact record (`recordLayout="compact"`): a title, the next
		   field under it, and the others on one line, so a phone's screen
		   holds several records. The group step between cards is the
		   related step, since the cards are rows of one list. */
		.record:has(:is(.compact-lead, .compact-meta)) {
			gap: var(--space-1);
			padding: var(--space-3) var(--space-4);
		}

		/* The title's line when a status stands beside it and the row's one
		   control ends it: the title and status wrap together, the control
		   keeps the line's end. */
		.record-head {
			display: flex;
			align-items: center;
			column-gap: var(--space-3);
		}

		.record-head-lead {
			display: flex;
			flex: 1;
			flex-wrap: wrap;
			align-items: center;
			min-inline-size: 0;
			column-gap: var(--space-3);
			row-gap: var(--space-1);
		}

		.record-head-end {
			flex: none;
			margin-inline-start: auto;
			padding-block-start: 0;
		}

		.compact-lead,
		.compact-meta {
			font-size: var(--text-body-sm-size);
			line-height: var(--text-body-sm-leading);
			font-variant-numeric: tabular-nums;
		}

		/* The fields run on as one line and wrap between fields, so a short
		   field fills the end of the line a long one left (#2746). Each dot
		   sits in the gap before its field; a field that starts a line puts
		   its dot past the line's start, which the clip hides; only that
		   edge is clipped, so a field too long for its line still shows. A
		   caller that wants one field to a line makes the line a column (the
		   Clients list). */
		.compact-meta {
			display: flex;
			flex-wrap: wrap;
			column-gap: var(--space-3);
			clip-path: inset(-100vmax -100vmax -100vmax 0);
			color: var(--color-on-surface-variant);
			overflow-wrap: anywhere;
		}

		.compact-field {
			display: flex;
			align-items: baseline;
			min-inline-size: 0;
		}

		.compact-value {
			min-inline-size: 0;
		}

		.compact-separator {
			flex: none;
			inline-size: var(--space-3);
			margin-inline-start: calc(-1 * var(--space-3));
			text-align: center;
		}

		/* The last row's hairline is the card's edge's job. */
		.record :global(dl > .row:last-child) {
			border-block-end: none;
		}

		.record-actions {
			padding-block-start: var(--space-2);
		}

		/* A block, so a numeric value can sit at its column's end. */
		.record-view .cell {
			display: block;
		}

		.record-view .cell.numeric {
			text-align: end;
			font-variant-numeric: tabular-nums;
		}

		/* The record view's own mirror of td.meta/muted above -- two of
		   the three, not all three (#740). `variant: 'body'` asks for
		   `--text-body-size`, which is what `th, td` has to be overridden
		   to give and what a `<dd>` here already inherits from `.frame >
		   *`: measured, `dd.variant-body` and its own `.record-view`
		   ancestor both compute to 15.13px at a 390px frame. A rule
		   restating that would have overridden nothing, so neither it nor
		   the class that selected it is written -- the same rule this
		   ticket applied to `td.content`'s missing `<dd>` counterpart. */
		.record-view .cell.meta {
			font-size: var(--text-meta-size);
			font-weight: var(--text-meta-weight);
			line-height: var(--text-meta-leading);
			letter-spacing: var(--text-meta-tracking);
			font-variant-numeric: tabular-nums;
		}

		.record-view .cell.muted {
			color: var(--color-on-surface-muted);
		}
	}
</style>
