import { createRawSnippet, type Snippet } from 'svelte';
import type { CDPSession } from '@vitest/browser-playwright';
import { cdp, page, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-svelte';
import DataTable, { type DataTableView } from './DataTable.svelte';
import type { NonEmpty } from '#lib/nonEmpty.js';
import { findDuplicateIds } from '#lib/duplicateIds.js';
import { defined } from '#testing/defined.js';
import { nonEmptyOf } from '#lib/nonEmpty.js';
// The record-view switch depends on the frame (a <stack-l>) actually
// being display:block -- that default lives in primitives.css, same as
// RecordDetail.svelte.spec.ts's own <container-l> dependency.
import '#lib/styles/app.css';

interface Row {
	name: string;
	status: string;
}

function removeActionSnippet(onRemove: (row: Row) => void) {
	return createRawSnippet<[Row]>((row) => {
		const handler = () => onRemove(row());
		return {
			render: () => `<button type="button">Remove</button>`,
			setup: (element) => {
				const button = element as HTMLButtonElement;
				button.addEventListener('click', handler);
				return () => button.removeEventListener('click', handler);
			}
		};
	});
}

const columns: NonEmpty<{ label: string; accessor: (row: Row) => string; content?: Snippet<[Row, DataTableView]> }> = [
	{ label: 'Name', accessor: (row: Row) => row.name },
	{ label: 'Status', accessor: (row: Row) => row.status }
];

const rows: Row[] = [
	{ name: 'Ada Lovelace', status: 'Active' },
	{ name: 'Grace Hopper', status: 'Inactive' }
];

const numericColumns = [
	{ label: 'Name', accessor: (row: Row) => row.name },
	{ label: 'Quantity', accessor: (row: Row) => row.status, numeric: true }
];

/*
 * #905: the row link and the per-column seams that share its cell. The
 * first column carries `rowHref` in both fixtures below -- one also
 * declaring `datetimeAccessor` (honored: a `<time>` wraps the link), one
 * also declaring `content` (refused: the link wins).
 */
const LINKED_INSTANT = '2026-09-12T14:30:00Z';

const linkedDatetimeColumns = [
	{
		label: 'Name',
		accessor: (row: Row) => row.name,
		datetimeAccessor: () => LINKED_INSTANT
	},
	{ label: 'Status', accessor: (row: Row) => row.status }
];

function markerSnippet() {
	return createRawSnippet<[Row]>(() => ({
		render: () => `<span data-testid="column-content">A snippet</span>`
	}));
}

const linkedContentColumns = [
	{ label: 'Name', accessor: (row: Row) => row.name, content: markerSnippet() },
	{ label: 'Status', accessor: (row: Row) => row.status }
];

const trailingContentColumns = [
	{ label: 'Name', accessor: (row: Row) => row.name },
	{ label: 'Status', accessor: (row: Row) => row.status, content: markerSnippet() }
];

/*
 * #740: a caller's snippet under NO class DataTable could recognize. The
 * component used to size a content cell off `.rollup-list`, a string only
 * the Clients list's own markup carried and nothing on `Column<T>` ever
 * named, so the fixtures below deliberately hand it a bare `<ul>` and a
 * bare run of text instead.
 */
function bareListSnippet() {
	return createRawSnippet<[Row]>(() => ({
		render: () =>
			`<ul data-testid="column-content"><li>Birth Engagement, contract signed</li><li>Postpartum Engagement awaiting a contract</li><li>Refused: no capacity this week</li></ul>`
	}));
}

function oneLineSnippet() {
	return createRawSnippet<[Row]>(() => ({
		render: () => `<span data-testid="column-content">Undeliverable</span>`
	}));
}

const bareListColumns = [
	{ label: 'Name', accessor: (row: Row) => row.name },
	{ label: 'Open Engagements', accessor: (row: Row) => row.status, content: bareListSnippet() }
];

const oneLineContentColumns = [
	{ label: 'Name', accessor: (row: Row) => row.name },
	{ label: 'Portal invite', accessor: (row: Row) => row.status, content: oneLineSnippet() }
];

// The brief's Density section, and what Skeleton reserves before rows
// arrive: `th, td { block-size: var(--row-height) }`, which is 40px at any
// container size with a fine pointer because `rem` is root-relative. The
// headless runner has only a mouse; the coarse-pointer row is
// COARSE_ROW_HEIGHT, in its own describe block (#1843). A target in a row
// is the row less its 1px rule, which the collapsed-border model draws
// inside the row's box.
const ROW_HEIGHT = 40;
const ROW_TARGET = 39;
const COARSE_ROW_HEIGHT = 45;
const COARSE_ROW_TARGET = 44;

function linkSnippet() {
	return createRawSnippet<[Row]>(() => ({
		render: () =>
			`<span data-testid="column-content">Blocked <a href="/settings/blocked-addresses">Blocked email addresses</a></span>`
	}));
}

const linkContentColumns = [
	{ label: 'Name', accessor: (row: Row) => row.name },
	{ label: 'Portal invite', accessor: (row: Row) => row.status, content: linkSnippet() }
];

interface SetupOptions {
	columns?: { label: string; accessor: (row: Row) => string; numeric?: boolean; grows?: boolean; track?: string; recordLabel?: string; besideTitle?: boolean; content?: Snippet<[Row, DataTableView]> }[];
	rows?: Row[];
	rowHref?: (row: Row) => string;
	rowLinkLabel?: (row: Row) => string;
	rowActions?: { label: string; onRemove: (row: Row) => void; isAtEnd?: boolean };
	hasMore?: boolean;
	onLoadMore?: () => void;
	isLoadingMore?: boolean;
	loadMoreError?: string;
	emptyMessage?: string;
	disclosure?: string;
	caption?: string;
	describedBy?: string;
	hasRowHeader?: boolean;
	isBusy?: boolean;
	columnWidths?: 'content' | 'even' | 'one-line';
	recordLayout?: 'list' | 'compact';
	recordColumns?: 'auto' | 'fill' | 'one';
}

/*
 * The frame is a container at 46rem (DataTable.svelte, ADR-0024), so the
 * viewport is pinned wide here rather than left to the runner's own
 * default -- a default narrower than that would make every assertion
 * about the <table> view fail for a reason that has nothing to do with
 * what the test actually checks. The record-view describe block below
 * sets it back down on purpose.
 */
const WIDE = [1440, 900] as const;
const NARROW = [390, 844] as const;

async function setup({
	columns: columnsOption = columns,
	rows: rowsOption = rows,
	rowHref,
	rowLinkLabel,
	rowActions,
	hasMore = false,
	onLoadMore,
	isLoadingMore = false,
	loadMoreError,
	emptyMessage = 'No records yet.',
	disclosure,
	caption,
	describedBy,
	hasRowHeader,
	isBusy,
	columnWidths,
	recordLayout,
	recordColumns
}: SetupOptions = {}) {
	await page.viewport(...WIDE);
	const { container } = await render(DataTable<Row>, {
		columns: defined(nonEmptyOf(columnsOption)),
		rows: rowsOption,
		rowHref,
		rowLinkLabel,
		rowActions: rowActions && {
			label: rowActions.label,
			content: removeActionSnippet(rowActions.onRemove),
			isAtEnd: rowActions.isAtEnd
		},
		hasMore,
		onLoadMore,
		isLoadingMore,
		loadMoreError,
		emptyMessage,
		disclosure,
		caption,
		describedBy,
		hasRowHeader,
		isBusy,
		columnWidths,
		recordLayout,
		recordColumns
	});
	return { container };
}

async function secondColumnLeft(values: string[]) {
	const { container } = await setup({
		columns: [
			{ label: 'Name', accessor: (row: Row) => row.name, track: '20ch' },
			{ label: 'Status', accessor: (row: Row) => row.status }
		],
		rows: values.map((name) => ({ ...defined(rows[0]), name })),
		columnWidths: 'one-line',
		caption: 'People'
	});
	await document.fonts.ready;
	const left = defined(container.querySelectorAll(':scope thead th')[1]).getBoundingClientRect().left;
	cleanup();
	return left;
}

async function cardsAcross(recordColumns: 'one' | 'fill') {
	await setup({ recordColumns, caption: 'People' });
	await page.viewport(850, 900);
	const cards = [...document.querySelectorAll('.record-view .record')].map((card) => card.getBoundingClientRect());
	expect(defined(cards[0]).width).toBeGreaterThan(0);
	cleanup();
	return cards.filter((card) => Math.abs(card.top - defined(cards[0]).top) <= 1).length;
}

describe('DataTable.svelte', () => {
	it('renders a scoped column header for each column', async () => {
		await setup();

		await expect.element(page.getByRole('columnheader', { name: 'Name' })).toBeVisible();
		await expect.element(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();
	});

	it('names the table with a caption a screen reader hears and a sighted reader does not see', async () => {
		await setup({ caption: 'Showing 2 Clients, soonest due first.' });

		const table = page.getByRole('table', { name: 'Showing 2 Clients, soonest due first.' });
		await expect.element(table).toBeVisible();
		const caption = table.element().querySelector('caption')!;
		expect(caption.textContent).toBe('Showing 2 Clients, soonest due first.');
		expect(caption.getBoundingClientRect().width).toBeLessThanOrEqual(1);
	});

	it('makes the first column the row header, drawn as a plain cell is', async () => {
		await setup();

		const header = page.getByRole('rowheader', { name: 'Ada Lovelace' });
		await expect.element(header).toBeVisible();
		await expect.element(header).toHaveAttribute('scope', 'row');
		// A body cell reads as one: not the column header's weight.
		const rowHeaderStyle = getComputedStyle(header.element());
		const cellStyle = getComputedStyle(page.getByRole('cell', { name: 'Active', exact: true }).element());
		expect(rowHeaderStyle.fontWeight).toBe(cellStyle.fontWeight);
		expect(rowHeaderStyle.textAlign).toBe(cellStyle.textAlign);
		expect(rowHeaderStyle.fontSize).toBe(cellStyle.fontSize);
		expect(rowHeaderStyle.fontWeight).not.toBe(
			getComputedStyle(page.getByRole('columnheader', { name: 'Name' }).element()).fontWeight
		);
	});

	it('draws the first column as plain cells when asked not to name rows by it', async () => {
		await setup({ hasRowHeader: false });

		await expect.element(page.getByRole('rowheader')).not.toBeInTheDocument();
		await expect.element(page.getByRole('cell', { name: 'Ada Lovelace' })).toBeVisible();
	});

	it('draws no caption when none is given', async () => {
		const { container } = await setup();

		expect(container.querySelector('caption')).toBeNull();
		expect(container.querySelector('.record-view')!.getAttribute('aria-label')).toBeNull();
	});

	it('describes the table, and the record view, by the element it is pointed at', async () => {
		const status = document.createElement('p');
		status.id = 'result-line';
		status.textContent = 'Showing 2 Clients, soonest due first.';
		document.body.append(status);
		try {
			await setup({ caption: 'Clients', describedBy: 'result-line' });

			await expect
				.element(page.getByRole('table', { name: 'Clients' }))
				.toHaveAccessibleDescription('Showing 2 Clients, soonest due first.');
			await page.viewport(...NARROW);
			await expect
				.element(page.getByRole('group', { name: 'Clients' }))
				.toHaveAccessibleDescription('Showing 2 Clients, soonest due first.');
		} finally {
			status.remove();
		}
	});

	it('stops a one-line table where its columns are satisfied, every fact on one line, the growing column at its track', async () => {
		const { container } = await setup({
			columns: [
				{ label: 'Name', accessor: (row: Row) => row.name },
				{ label: 'Status', accessor: (row: Row) => row.status, grows: true, track: '30ch' }
			],
			columnWidths: 'one-line',
			caption: 'People'
		});

		await expect.element(page.getByRole('columnheader', { name: 'Name' })).toBeVisible();
		await document.fonts.ready;
		const table = container.querySelector('table')!.getBoundingClientRect();
		// A wide frame's room is left after the table, never spread between a name and its status.
		expect(table.width).toBeLessThan(WIDE[0] / 2);
		const status = page.getByRole('columnheader', { name: 'Status' }).element();
		const track = Number(getComputedStyle(status).fontSize.replace('px', '')) * 30 * 0.5;
		expect(status.getBoundingClientRect().width).toBeGreaterThan(track);
		for (const header of page.getByRole('rowheader').elements()) {
			const range = document.createRange();
			range.selectNodeContents(header);
			expect(range.getClientRects()).toHaveLength(1);
		}
	});

	it('keeps a growing value longer than its track on one line while the frame has room', async () => {
		await setup({
			columns: [
				{ label: 'Status', accessor: (row: Row) => row.status },
				{ label: 'Name', accessor: (row: Row) => row.name, grows: true, track: '5ch' }
			],
			columnWidths: 'one-line',
			caption: 'People'
		});

		await expect.element(page.getByRole('cell', { name: 'Ada Lovelace' })).toBeVisible();
		for (const cell of page.getByRole('cell').elements()) {
			const range = document.createRange();
			range.selectNodeContents(cell);
			expect(range.getClientRects()).toHaveLength(1);
		}
	});

	it('holds a column at its track whatever its rows say, so the columns after it start at one x', async () => {
		expect(await secondColumnLeft(['Ada'])).toBeCloseTo(await secondColumnLeft(['Ada Lovelace']), 0);
	});

	it('draws one card to a line at every width when recordColumns is one, and two where the frame holds two when it is fill', async () => {
		expect(await cardsAcross('one')).toBe(1);
		expect(await cardsAcross('fill')).toBeGreaterThan(1);
	});

	it('moves no column left of the growing one when a column right of it is left out of a one-line table', async () => {
		const oneLine = [
			{ label: 'Name', accessor: (row: Row) => row.name },
			{ label: 'Status', accessor: (row: Row) => row.status, grows: true },
			{ label: 'Extra', accessor: () => 'Some words' }
		];
		await setup({ columns: oneLine, columnWidths: 'one-line', caption: 'People' });
		await expect.element(page.getByRole('columnheader', { name: 'Name' })).toBeVisible();
		const statusBefore = page.getByRole('columnheader', { name: 'Status' }).element().getBoundingClientRect();

		const firstTwo = defined(nonEmptyOf(oneLine.slice(0, 2)));
		await render(DataTable<Row>, {
			columns: firstTwo,
			rows,
			emptyMessage: '',
			columnWidths: 'one-line',
			caption: 'Others'
		});

		const statusAfter = page.getByRole('columnheader', { name: 'Status' }).nth(1).element().getBoundingClientRect();
		expect(statusAfter.left).toBeCloseTo(statusBefore.left, 0);
		expect(statusAfter.width).toBeCloseTo(statusBefore.width, 0);
	});

	it('draws a compact record as the name, the next field, then the rest on one line, with labels read not drawn', async () => {
		await setup({ columns: [...columns, { label: 'Doula', accessor: () => 'Priya Raman' }], recordLayout: 'compact', caption: 'People' });
		await page.viewport(...NARROW);

		const record = page.getByRole('group', { name: 'People' }).element().firstElementChild as HTMLElement;
		expect(record.textContent).toMatch(/Ada Lovelace.*Status:\s+Active.*Doula:\s+Priya Raman/s);
	});

	it('hands a compact record\'s snippet cells the record view', async () => {
		const viewSnippet = createRawSnippet<[Row, DataTableView]>((_row, view) => ({
			render: () => `<span>drawn in ${view()}</span>`
		}));
		const twoMore = [
			defined(columns[0]),
			{ label: 'Status', accessor: (row: Row) => row.status, content: viewSnippet },
			{ label: 'Doula', accessor: () => 'Priya Raman', content: viewSnippet }
		];
		await setup({ columns: twoMore, recordLayout: 'compact', caption: 'People' });
		await page.viewport(...NARROW);

		const record = page.getByRole('group', { name: 'People' }).element().firstElementChild as HTMLElement;
		expect(record.textContent).toContain('drawn in record');
	});

	it('draws a compact record with nothing on its second line when it holds one field', async () => {
		await setup({ recordLayout: 'compact', caption: 'People' });
		await page.viewport(...NARROW);

		const record = page.getByRole('group', { name: 'People' }).element().firstElementChild as HTMLElement;
		expect(record.textContent).toMatch(/Ada Lovelace.*Status:\s+Active/s);
	});

	it('draws no last line for a compact record that says nothing in it, though another does', async () => {
		await setup({ columns: [...columns, { label: 'Doula', accessor: (row: Row) => (row.name === 'Ada Lovelace' ? 'Priya Raman' : '') }], recordLayout: 'compact', caption: 'People' });
		await page.viewport(...NARROW);

		const metas = [...page.getByRole('group', { name: 'People' }).element().querySelectorAll('.compact-meta')] as HTMLElement[];
		expect(metas).toHaveLength(1);
		expect(defined(metas[0]).textContent).toContain('Priya Raman');
	});

	it('never ends or starts a compact record’s wrapped line on a dot', async () => {
		const days = ['Sent', 'Paid', 'Due'].map((label) => ({ label, accessor: () => `${label} Nov 12, 2026` }));
		await setup({ columns: [...columns, ...days], recordLayout: 'compact', caption: 'People' });
		await page.viewport(...NARROW);

		// No accessible signal: the dots are aria-hidden, and where each is drawn is the fact.
		const meta = page.getByRole('group', { name: 'People' }).element().querySelector<HTMLElement>('.compact-meta')!;
		const fields = [...meta.children] as HTMLElement[];
		const tops = new Set(fields.map((field) => Math.round(field.getBoundingClientRect().top)));
		expect(tops.size, 'the fields wrap to more than one line').toBeGreaterThan(1);
		expect(tops.size, 'and two of them share a line').toBeLessThan(fields.length);
		const edge = meta.getBoundingClientRect().left;
		const dots = fields.map((field) => field.querySelector('[aria-hidden="true"]'));
		expect(dots[0]).toBeNull();
		const misplaced = fields.flatMap((field, index) => {
			if (index === 0) return [];
			const isLineStart = Math.round(field.getBoundingClientRect().top) !== Math.round(defined(fields[index - 1]).getBoundingClientRect().top);
			const isPastEdge = dots[index]!.getBoundingClientRect().right <= edge;
			return isPastEdge === isLineStart ? [] : [`field ${index}'s dot is past the line's start only when the field starts a line`];
		});
		expect(misplaced).toEqual([]);
	});

	it('draws a besideTitle field on the title’s line, with the other fields sharing one line and the row’s control at the line’s end', async () => {
		const { container } = await setup({
			columns: [
				{ label: 'Name', accessor: (row: Row) => row.name },
				{ label: 'Kind', recordLabel: 'Kind', accessor: () => 'Prenatal' },
				{
					label: 'Status',
					accessor: (row: Row) => row.status,
					besideTitle: true,
					content: createRawSnippet<[Row, DataTableView]>((row, view) => ({ render: () => `<b data-view="${view()}">${row().status}</b>` }))
				},
				{ label: 'Due', recordLabel: 'Due', accessor: () => 'Fri Dec 4' }
			],
			rowActions: { label: 'Details', onRemove: () => {}, isAtEnd: true },
			recordLayout: 'compact',
			caption: 'People'
		});
		await page.viewport(...NARROW);

		const record = container.querySelector<HTMLElement>(':scope .record-view .record')!;
		const head = record.querySelector<HTMLElement>('.record-head')!;
		expect(head.textContent).toMatch(/Ada Lovelace.*Status:\s+Active.*Remove/s);
		expect(head.querySelector('button')).not.toBeNull();
		expect(record.querySelector('.compact-lead')).toBeNull();
		expect(record.querySelector('.compact-meta')!.textContent).toMatch(/Kind Prenatal.*Due Fri Dec 4/s);
		expect(record.querySelector('.compact-meta')!.textContent).not.toContain('Active');
		expect(record.querySelectorAll(':scope > .record-actions')).toHaveLength(0);
	});

	it('draws a column’s recordLabel before its value on a compact card and reads the column’s own label no more', async () => {
		const { container } = await setup({
			columns: [
				{ label: 'Name', accessor: (row: Row) => row.name },
				{ label: 'Kind', accessor: () => 'Prenatal' },
				{ label: 'Days on call', recordLabel: 'On call', accessor: () => 'until Fri Dec 18' },
				{ label: 'Due', recordLabel: 'Due', accessor: () => 'Fri Dec 4' }
			],
			recordLayout: 'compact',
			caption: 'People'
		});
		await page.viewport(...NARROW);

		const record = container.querySelector<HTMLElement>(':scope .record-view .record')!;
		expect([...record.querySelectorAll('.compact-value')].map((value) => value.textContent)).toEqual([
			'On call until Fri Dec 18',
			'Due Fri Dec 4'
		]);
		expect([...record.querySelectorAll('.visually-hidden')].map((label) => label.textContent)).toEqual(['Kind: ']);
	});

	it('keeps a compact field’s dot on the line its value starts, even when the value is a block', async () => {
		const block = createRawSnippet<[Row, DataTableView]>(() => ({ render: () => '<div>Covered by Marisol Terrazas, then Lena Vasquez</div>' }));
		const days = ['Sent', 'Paid'].map((label) => ({ label, accessor: () => `${label} Nov 12, 2026` }));
		const { container } = await setup({
			columns: [...columns, ...days, { label: 'Cover', accessor: () => 'Covered', content: block }] as typeof columns,
			recordLayout: 'compact',
			caption: 'People'
		});
		await page.viewport(...NARROW);

		const meta = container.querySelector<HTMLElement>(':scope .record-view .compact-meta')!;
		for (const field of [...meta.children].slice(1)) {
			const dot = field.querySelector('.compact-separator')!.getBoundingClientRect();
			const value = field.querySelector('.compact-value')!.getBoundingClientRect();
			expect(Math.abs(dot.top - value.top), 'the dot sits on the first line of its value').toBeLessThan(6);
		}
	});

	it('marks the table and the record view busy while a newer page is on its way', async () => {
		await setup({ caption: 'Clients', isBusy: true });

		await expect.element(page.getByRole('table', { name: 'Clients' })).toHaveAttribute('aria-busy', 'true');
		await page.viewport(...NARROW);
		await expect.element(page.getByRole('group', { name: 'Clients' })).toHaveAttribute('aria-busy', 'true');
	});

	it('gives the record view the caption as its accessible name', async () => {
		await setup({ caption: 'Showing 2 Clients, soonest due first.' });
		await page.viewport(...NARROW);

		await expect.element(page.getByRole('group', { name: 'Showing 2 Clients, soonest due first.' })).toBeVisible();
	});

	it('renders each row via the column accessors', async () => {
		await setup();

		await expect.element(page.getByRole('rowheader', { name: 'Ada Lovelace' })).toBeVisible();
		await expect.element(page.getByRole('cell', { name: 'Active', exact: true })).toBeVisible();
		await expect.element(page.getByRole('rowheader', { name: 'Grace Hopper' })).toBeVisible();
		await expect.element(page.getByRole('cell', { name: 'Inactive' })).toBeVisible();
	});

	// #2015: an empty list is its empty state, once, with no header row
	// standing over nothing -- at a wide frame and a narrow one alike.
	it('draws the empty state once, with no table, when rows is empty', async () => {
		await setup({ rows: [] });

		await expect.element(page.getByText('No records yet.')).toBeVisible();
		expect(page.getByText('No records yet.').elements()).toHaveLength(1);
		expect(page.getByRole('table').elements()).toHaveLength(0);
		expect(page.getByRole('columnheader').elements()).toHaveLength(0);

		await page.viewport(...NARROW);
		await expect.element(page.getByText('No records yet.')).toBeVisible();
	});

	it('draws nothing for an empty list whose message is empty', async () => {
		await setup({ rows: [], emptyMessage: '' });

		expect(page.getByRole('table').elements()).toHaveLength(0);
		expect(page.getByRole('paragraph').elements()).toHaveLength(0);
	});

	it('offers the empty action that makes the first row', async () => {
		await page.viewport(...WIDE);
		await render(DataTable<Row>, {
			columns,
			rows: [],
			emptyMessage: 'No records yet.',
			emptyAction: { label: 'Add a record', href: '/records/new' }
		});

		await expect
			.element(page.getByRole('link', { name: 'Add a record' }))
			.toHaveAttribute('href', '/records/new');
	});

	it('renders the first cell as a link to rowHref when provided', async () => {
		const { container } = await setup({ rowHref: (row) => `/clients/${row.name}` });

		const link = page.getByRole('link', { name: 'Ada Lovelace' });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveAttribute('href', '/clients/Ada Lovelace');
		// Scoped to .table-view: the record view links the same rows, and
		// counting the whole container would count both trees' anchors.
		expect(container.querySelector('.table-view')!.querySelectorAll('a')).toHaveLength(rows.length);
	});

	// Two rows that read alike are two links a list of links tells apart.
	it('names each row link with rowLinkLabel, keeping its visible text', async () => {
		await setup({ rowHref: (row) => `/clients/${row.name}`, rowLinkLabel: (row) => `${row.name}, ${row.status}` });

		const link = page.getByRole('link', { name: `${defined(rows[0]).name}, ${defined(rows[0]).status}`, exact: true });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveTextContent(defined(rows[0]).name);
	});

	/*
	 * #905, ADR-0022: the row link used to swallow its column's
	 * `datetimeAccessor`, so the instant "carried underneath and never
	 * replaced" was dropped with no error. Both facts are asserted at
	 * once here -- the link is exactly what it was, and the instant is on
	 * the `<time>` that wraps it.
	 */
	it('keeps a first column its ISO instant while it carries the row link', async () => {
		const { container } = await setup({
			columns: linkedDatetimeColumns,
			rowHref: (row) => `/clients/${row.name}`
		});

		const link = page.getByRole('link', { name: 'Ada Lovelace' });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveAttribute('href', '/clients/Ada Lovelace');

		const time = container.querySelector(':scope .table-view time')!;
		expect(time).toHaveAttribute('datetime', LINKED_INSTANT);
		expect(time).toHaveTextContent('Ada Lovelace');
		expect(time.querySelector('a')).toHaveAttribute('href', '/clients/Ada Lovelace');
	});

	// #905: the documented refusal -- arbitrary caller markup cannot be
	// wrapped in one row link, so the link wins and the snippet is skipped.
	it('renders the row link and not the snippet when a first column declares content', async () => {
		const { container } = await setup({
			columns: linkedContentColumns,
			rowHref: (row) => `/clients/${row.name}`
		});

		const link = page.getByRole('link', { name: 'Ada Lovelace' });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveAttribute('href', '/clients/Ada Lovelace');
		expect(container.querySelector('[data-testid="column-content"]')).toBeNull();
	});

	it('renders a column snippet in place of its accessor when the column carries no row link', async () => {
		const { container } = await setup({
			columns: trailingContentColumns,
			rowHref: (row) => `/clients/${row.name}`
		});

		expect(
			container.querySelectorAll(':scope .table-view [data-testid="column-content"]')
		).toHaveLength(rows.length);
		expect(container.querySelector(':scope .table-view tbody')!.textContent).not.toContain('Active');
	});

	it('renders plain cells with no links when rowHref is omitted', async () => {
		const { container } = await setup();

		await expect.element(page.getByRole('rowheader', { name: 'Ada Lovelace' })).toBeVisible();
		expect(container.querySelector('.table-view')!.querySelectorAll('a')).toHaveLength(0);
	});

	it('renders a load-more button and calls onLoadMore when clicked', async () => {
		const onLoadMore = vi.fn();
		await setup({ hasMore: true, onLoadMore });

		const button = page.getByRole('button', { name: 'Load more' });
		await expect.element(button).toBeVisible();
		await button.click({ force: true });

		expect(onLoadMore).toHaveBeenCalledOnce();
	});

	// #2105: focus follows the rows "Load more" added, in the tree on
	// screen, so it is not lost when the last page removes the button.
	it.each([
		{ width: 'wide', viewport: WIDE },
		{ width: 'narrow', viewport: NARROW }
	])('moves focus to the first row "Load more" added, $width', async ({ viewport }) => {
		const added: Row = { name: 'Katherine Johnson', status: 'Active' };
		const onLoadMore = vi.fn();
		await page.viewport(viewport[0], viewport[1]);
		const { rerender } = await render(DataTable<Row>, {
			columns,
			rows,
			hasMore: true,
			onLoadMore,
			emptyMessage: 'No records yet.'
		});
		onLoadMore.mockImplementation(() => void rerender({ rows: [...rows, added], hasMore: false }));

		await page.getByRole('button', { name: 'Load more' }).click();

		await expect.poll(() => document.activeElement?.getAttribute('tabindex')).toBe('-1');
		expect(document.activeElement?.textContent).toContain('Katherine Johnson');
		expect(document.activeElement?.textContent).not.toContain('Ada Lovelace');
	});

	// #2119: a keyboard user whose "Load more" fails is still on the
	// button, so the next Tab does not start at the top of the page, and
	// focus moves to no row, since the load added none.
	it('keeps focus on "Load more" while it loads and after it fails', async () => {
		const onLoadMore = vi.fn();
		await page.viewport(...WIDE);
		const { rerender } = await render(DataTable<Row>, {
			columns,
			rows,
			hasMore: true,
			onLoadMore,
			emptyMessage: 'No records yet.'
		});
		onLoadMore.mockImplementation(() => void rerender({ isLoadingMore: true }));
		const button = page.getByRole('button', { name: 'Load more' });

		(button.element() as HTMLButtonElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(button).toHaveAttribute('aria-busy', 'true');
		await expect.element(button).toHaveFocus();

		await rerender({ isLoadingMore: false, loadMoreError: 'Failed to load more records' });

		await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to load more records');
		await expect.element(page.getByRole('button', { name: 'Try again' })).toHaveFocus();
		expect(onLoadMore).toHaveBeenCalledOnce();
	});

	it('renders no load-more button when hasMore is false', async () => {
		await setup();

		await expect.element(page.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	it('renders no load-more button when hasMore is true but onLoadMore is omitted', async () => {
		await setup({ hasMore: true });

		await expect.element(page.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	it('shows the load-more button in a loading state while isLoadingMore is true', async () => {
		await setup({ hasMore: true, onLoadMore: vi.fn(), isLoadingMore: true });

		const button = page.getByRole('button', { name: 'Load more' });
		await expect.element(button).toHaveAttribute('aria-busy', 'true');
		await expect.element(button).toHaveAttribute('aria-disabled', 'true');
	});

	it('renders loadMoreError next to the load-more button without hiding the existing rows', async () => {
		await setup({
			hasMore: true,
			onLoadMore: vi.fn(),
			loadMoreError: 'Failed to load more records'
		});

		await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to load more records');
		await expect.element(page.getByRole('rowheader', { name: 'Ada Lovelace' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	it('renders no loadMoreError notice when it is omitted', async () => {
		await setup({ hasMore: true, onLoadMore: vi.fn() });

		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});

	it('renders no trailing action column when rowActions is omitted', async () => {
		const { container } = await setup();

		expect(container.querySelectorAll('th[scope="col"]')).toHaveLength(2);
	});

	it('renders a trailing header and per-row action content when rowActions is provided', async () => {
		const onRemove = vi.fn();
		await setup({ rowActions: { label: 'Actions', onRemove } });

		await expect.element(page.getByRole('columnheader', { name: 'Actions' })).toBeVisible();

		const buttons = page.getByRole('button', { name: 'Remove' });
		await expect.element(buttons.nth(0)).toBeVisible();
		await buttons.nth(1).click();

		expect(onRemove).toHaveBeenCalledExactlyOnceWith(rows[1]);
	});

	/*
	 * #666: both trees are built at every width, so a caller's snippet runs
	 * twice per row. The snippet below folds the view discriminator into the
	 * id it assigns, which is the only thing that keeps the two copies
	 * apart -- with no discriminator to fold in, every id here would exist
	 * twice and each `aria-describedby` would resolve to the <table> copy
	 * whichever view is on screen.
	 */
	it('gives a rowActions snippet what it needs to keep its ids unique across both trees', async () => {
		const { container } = await render(DataTable<Row>, {
			columns,
			rows,
			emptyMessage: 'No records yet.',
			rowActions: {
				label: 'Actions',
				content: createRawSnippet<[Row, DataTableView]>((row, view) => ({
					render: () =>
						`<span id="${view()}-${row().name.replaceAll(' ', '-')}-name">${row().name}</span>`
				}))
			}
		});

		expect(findDuplicateIds(container)).toEqual([]);
		// The querySelector exception, case 3 (.claude/rules/svelte-tests.md):
		// an id is not in the accessible tree, and the count guards against a
		// vacuous pass -- a snippet that assigned no id would satisfy the line
		// above too. Two rows, one id per row per tree.
		expect(container.querySelectorAll('[id]')).toHaveLength(rows.length * 2);
	});

	/*
	 * The same seam on a column's own snippet. `Column.content` deliberately
	 * carries `rowActions.content`'s exact shape, and it is rendered into
	 * both trees by the same shared cell snippet, so it needs the same
	 * discriminator for the same reason.
	 */
	it('gives a column content snippet what it needs to keep its ids unique across both trees', async () => {
		const { container } = await render(DataTable<Row>, {
			columns: [
				defined(columns[0]),
				{
					label: 'Status',
					accessor: (row: Row) => row.status,
					content: createRawSnippet<[Row, DataTableView]>((row, view) => ({
						render: () =>
							`<span id="${view()}-${row().name.replaceAll(' ', '-')}-status">${row().status}</span>`
					}))
				}
			],
			rows,
			emptyMessage: 'No records yet.'
		});

		expect(findDuplicateIds(container)).toEqual([]);
		// The querySelector exception, case 3 (.claude/rules/svelte-tests.md):
		// an id is not in the accessible tree, and the count guards against a
		// vacuous pass -- a snippet that assigned no id would satisfy the line
		// above too. Two rows, one id per row per tree.
		expect(container.querySelectorAll('[id]')).toHaveLength(rows.length * 2);
	});

	it('right-aligns a numeric column, header and body cells alike, and leaves a text column start-aligned', async () => {
		await setup({ columns: numericColumns });

		const header = page.getByRole('columnheader', { name: 'Quantity' });
		const cell = page.getByRole('cell', { name: 'Active', exact: true });
		expect(getComputedStyle(header.element()).textAlign).toBe('end');
		expect(getComputedStyle(cell.element()).textAlign).toBe('end');

		const nameHeader = page.getByRole('columnheader', { name: 'Name' });
		expect(getComputedStyle(nameHeader.element()).textAlign).toBe('start');
	});
});

/*
 * The activity ledger's own signature treatment (brief.md's #433
 * amendment): a meta date column at tabular figures, the event in body
 * text, the actor muted -- and, on the Client portal only, the whole
 * table behind a closed disclosure. Class presence is what's asserted,
 * the same way Text.svelte.spec.ts checks its own type-step/tone classes
 * rather than a resolved CSS custom property -- the class is the
 * component's own contract; the token behind it is tokens.spec.ts's job.
 */
// How far a cell's words start inside the cell.
const inset = (name: string, role: 'columnheader' | 'rowheader' | 'cell') => {
	const cell = page.getByRole(role, { name }).first().element();
	const words = document.createRange();
	words.selectNodeContents(cell);
	return words.getBoundingClientRect().left - cell.getBoundingClientRect().left;
};

describe('the first column’s edge', () => {
	it('takes the first column’s inset away, header and rows alike, and leaves the other columns’ alone', async () => {
		await setup();

		expect(inset('Name', 'columnheader')).toBeLessThan(0.5);
		expect(inset('Ada Lovelace', 'rowheader')).toBeLessThan(0.5);
		expect(inset('Status', 'columnheader')).toBeGreaterThan(0);
		expect(inset('Active', 'cell')).toBeGreaterThan(0);
	});

	it('starts the first column’s words at the table’s own edge', async () => {
		await setup();

		const table = page.getByRole('table').element().getBoundingClientRect();
		const range = document.createRange();
		range.selectNodeContents(page.getByRole('rowheader', { name: 'Ada Lovelace' }).element());
		expect(Math.abs(range.getBoundingClientRect().left - table.left)).toBeLessThanOrEqual(1);
	});
});

describe('the activity ledger treatment (#486)', () => {
	const ledgerColumns = [
		{ label: 'When', accessor: (row: Row) => row.name, variant: 'meta' as const },
		{ label: 'What', accessor: (row: Row) => row.status, variant: 'body' as const },
		{ label: 'Who', accessor: (row: Row) => row.name, variant: 'muted' as const }
	];

	it('marks the meta column body cells, header excluded', async () => {
		const { container } = await setup({ columns: ledgerColumns });

		expect(container.querySelectorAll(':scope .table-view tbody :is(td, th).meta')).toHaveLength(rows.length);
		expect(container.querySelector(':scope .table-view thead th.meta')).toBeNull();
	});

	it('marks the body-variant column body cells', async () => {
		const { container } = await setup({ columns: ledgerColumns });

		expect(container.querySelectorAll(':scope .table-view tbody :is(td, th).variant-body')).toHaveLength(rows.length);
	});

	it('marks the muted column body cells', async () => {
		const { container } = await setup({ columns: ledgerColumns });

		expect(container.querySelectorAll(':scope .table-view tbody :is(td, th).muted')).toHaveLength(rows.length);
	});

	/*
	 * #1945, the brief's "a fixed date column in `meta`": in a table too
	 * narrow for its words, the event takes the wrap and the date keeps one
	 * line. Line count by the distinct tops of the cell's own Range rects,
	 * which a `<time>` inside it does not double.
	 */
	it('keeps the date on one line when the table is narrowed', async () => {
		await page.viewport(...WIDE);
		const host = document.createElement('div');
		host.style.inlineSize = '56rem';
		document.body.append(host);
		const event = 'Employment type changed from contractor to employee, '.repeat(6);
		try {
			const { container } = await render(
				DataTable<Row>,
				{
					columns: [
						{
							label: 'When',
							accessor: () => 'Jul 31, 2026, 8:00pm',
							variant: 'meta' as const
						},
						{ label: 'What', accessor: () => event, variant: 'body' as const },
						{ label: 'Who', accessor: () => event, variant: 'muted' as const }
					],
					rows: rows.slice(0, 1),
					emptyMessage: 'No records yet.'
				},
				{ baseElement: host }
			);
			const lines = (cell: Element) => {
				const range = document.createRange();
				range.selectNodeContents(cell);
				return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
			};

			// Geometry, which the accessible tree does not carry (svelte-tests.md, case 1's reason).
			expect(lines(container.querySelector(':scope .table-view tbody :is(td, th).variant-body')!)).toBeGreaterThan(
				1
			);
			expect(lines(container.querySelector(':scope .table-view tbody :is(td, th).meta')!)).toBe(1);
		} finally {
			host.remove();
		}
	});

	/*
	 * #2091: a column marked `wraps` takes the room its facts leave. In a
	 * table too narrow for the note's one line, the note wraps, every fact
	 * keeps one line, and the row's one control keeps its word whole.
	 */
	it('wraps only its wrapping column when the table is narrowed', async () => {
		await page.viewport(...WIDE);
		const host = document.createElement('div');
		host.style.inlineSize = '56rem';
		document.body.append(host);
		const note = 'Talked through the birth plan and the hospital bag, and practiced positions. '.repeat(3);
		try {
			const { container } = await render(
				DataTable<Row>,
				{
					columns: [
						{ label: 'Date', accessor: () => 'Sep 12, 2026, 10:30am' },
						{ label: 'Doula', accessor: (row: Row) => row.name },
						{ label: 'Notes', accessor: () => note, wraps: true }
					],
					rows: rows.slice(0, 1),
					rowActions: { label: 'Actions', content: removeActionSnippet(vi.fn()) },
					emptyMessage: 'No records yet.'
				},
				{ baseElement: host }
			);
			const lines = (cell: Element) => {
				const range = document.createRange();
				range.selectNodeContents(cell);
				return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
			};
			// Geometry, which the accessible tree does not carry (svelte-tests.md, case 1's reason).
			const cells = [...container.querySelectorAll(':scope .table-view tbody :is(td, th)')];

			expect(lines(defined(cells[2]))).toBeGreaterThan(1);
			expect(cells.slice(0, 2).map((cell) => lines(cell))).toEqual([1, 1]);
			expect(lines(defined(cells[3]).querySelector('button')!)).toBe(1);
		} finally {
			host.remove();
		}
	});

	it('applies no variant class when a column asks for none', async () => {
		const { container } = await setup();

		expect(
			container.querySelector(':scope .table-view tbody :is(td, th).meta, :scope .table-view tbody :is(td, th).muted, :scope .table-view tbody :is(td, th).variant-body')
		).toBeNull();
	});

	// ADR-0022: "the exact instant is carried underneath and never
	// replaced -- the rendered element keeps the full timestamp as its
	// machine-readable value". `<time datetime>` is that carrier.
	it('wraps a datetimeAccessor column in a <time> element carrying the raw instant', async () => {
		const datetimeColumns = [
			{ label: 'Name', accessor: (row: Row) => row.name },
			{
				label: 'When',
				accessor: () => '2 hours ago',
				datetimeAccessor: () => '2027-01-01T10:00:00Z'
			}
		];
		const { container } = await setup({ columns: datetimeColumns });

		const time = container.querySelector(':scope .table-view time')!;
		expect(time).toHaveTextContent('2 hours ago');
		expect(time).toHaveAttribute('datetime', '2027-01-01T10:00:00Z');
	});

	it('renders plain text with no <time> element when datetimeAccessor is omitted', async () => {
		const { container } = await setup();

		expect(container.querySelector(':scope .table-view time')).toBeNull();
	});

	it('renders open with no disclosure wrapper when disclosure is omitted', async () => {
		const { container } = await setup();

		await expect.element(page.getByRole('rowheader', { name: 'Ada Lovelace' })).toBeVisible();
		expect(container.querySelector('details')).toBeNull();
	});

	// A closed <details> removes its hidden content from the accessibility
	// tree entirely (not merely `not visible`), so `getByRole` -- which
	// queries that tree -- can never resolve a cell inside it; this is the
	// same "no accessible signal for a visual fact" case svelte-tests.md's
	// rule 1 already carves out for the table-view/record-view switch
	// above, checked here by computed style instead.
	it('wraps the table in a closed disclosure named by the disclosure string, when given', async () => {
		const { container } = await setup({ disclosure: 'Everything that has happened' });

		await expect.element(page.getByText('Everything that has happened')).toBeVisible();
		expect(getComputedStyle(container.querySelector('.frame')!).display).toBe('none');

		await page.getByText('Everything that has happened').click();
		await expect.element(page.getByRole('rowheader', { name: 'Ada Lovelace' })).toBeVisible();
		expect(getComputedStyle(container.querySelector('.frame')!).display).not.toBe('none');
	});
});

/*
 * #740: the geometry of a cell a caller drew itself.
 *
 * `querySelector` throughout, under svelte-tests.md's THIRD sanctioned
 * case -- a fact that is not about any one element's accessible identity.
 * A box is that kind of fact: how tall the row is, and whether the
 * snippet's own box clears the row rule above and below it, are geometry,
 * and geometry is not in the accessible tree for any query to ask about.
 * Rule 1's sibling case applies on top of it, since both trees carry the
 * same accessible content and a role query cannot say which of the two
 * boxes it returned.
 *
 * Measured rather than asserted against a class name on purpose. The
 * defect this closes was a class name doing the work -- `.rollup-list`,
 * which `Column<T>` never mentioned -- so a spec keyed on `td.content`
 * would only have swapped one unstated string for another. What a caller
 * can actually observe is the room its markup gets.
 */
function firstRow(container: HTMLElement): HTMLElement {
	return container.querySelector<HTMLElement>(':scope .table-view tbody tr')!;
}

function firstRowCells(container: HTMLElement): HTMLElement[] {
	return [...container.querySelectorAll<HTMLElement>(':scope .table-view tbody tr:first-child :is(td, th)')];
}

function firstRowCell(container: HTMLElement, index: number): HTMLElement {
	return defined(firstRowCells(container)[index]);
}

/**
`getComputedStyle` answers in `px` strings; this is the number in one.
*/
function toPixels(length: string): number {
	return Number(length.replace('px', ''));
}

describe('a cell that renders a column snippet (#740)', () => {
	it('grows past the fixed row height for a snippet taller than one line', async () => {
		const { container } = await setup({ columns: bareListColumns });

		expect(firstRow(container).getBoundingClientRect().height).toBeGreaterThan(ROW_HEIGHT);
	});

	/*
	 * The half a fixed row height never broke and vertical padding did:
	 * `th, td` writes `padding: 0 var(--space-3)`, so before this the
	 * three lines filled the cell edge to edge and sat on the row rule.
	 */
	it('keeps a snippet clear of the row rule its plain siblings sit against', async () => {
		const { container } = await setup({ columns: bareListColumns });

		const plain = firstRowCell(container, 0);
		const content = firstRowCell(container, 1);
		const room = toPixels(getComputedStyle(content).paddingBlockStart);
		// The comparison is against a plain cell in the SAME row rather than
		// against a number: `th, td` writes `padding: 0 var(--space-3)`, and
		// what a content cell needs is that zero to stop applying to it.
		expect(toPixels(getComputedStyle(plain).paddingBlockStart)).toBe(0);
		expect(room).toBeGreaterThan(0);

		const cell = content.getBoundingClientRect();
		const snippet = container
			.querySelector(':scope .table-view [data-testid="column-content"]')!
			.getBoundingClientRect();
		expect(snippet.top - cell.top).toBeGreaterThanOrEqual(room);
		expect(cell.bottom - snippet.bottom).toBeGreaterThanOrEqual(room);
	});

	/*
	 * The other side of that padding, and the reason it is what the row
	 * leaves around one line rather than a spacing step: the Clients
	 * list's Portal invite column is a ONE-line snippet, and a table whose
	 * every row grew because one column declared `content` would break the
	 * brief's Density section and stop Skeleton reserving the right space.
	 * With `--space-1` and the 16px type floors (ADR-0060, #1943) this row
	 * read 40.03px at this describe's 1440px viewport and 42.8px at the
	 * ramp's ceiling; #1945 derived the padding from `1lh`.
	 */
	it('leaves the fixed row height alone for a snippet of a single line', async () => {
		const { container } = await setup({ columns: oneLineContentColumns });

		expect(firstRow(container).getBoundingClientRect().height).toBe(ROW_HEIGHT);
	});

	/*
	 * The documented refusal on `Column.content`, seen as geometry: a
	 * first column carrying `rowHref` renders the row link and skips the
	 * snippet, so that cell is one line of link text and must not be
	 * treated as a content cell either.
	 */
	it('treats a first column whose snippet is refused as the plain cell it renders', async () => {
		const { container } = await setup({
			columns: linkedContentColumns,
			rowHref: (row) => `/clients/${row.name}`
		});

		const linked = firstRowCell(container, 0);
		expect(toPixels(getComputedStyle(linked).paddingBlockStart)).toBe(0);
		expect(firstRow(container).getBoundingClientRect().height).toBe(ROW_HEIGHT);
	});

	/*
	 * #1843: a target in a row takes the row's height as its floor, so a
	 * content cell's padding would make the row taller than its target.
	 * The Clients list's "Blocked email addresses" link is this cell.
	 */
	it('drops the padding of a content cell that holds a link', async () => {
		const { container } = await setup({ columns: linkContentColumns });

		const content = firstRowCell(container, 1);
		expect(toPixels(getComputedStyle(content).paddingBlockStart)).toBe(0);
		expect(toPixels(getComputedStyle(content).paddingBlockEnd)).toBe(0);
	});
});

// A role query skips the record view's copy of the link, which CSS hides
// at this width, so the element it returns is the row's own.
async function rowLinkHeight(): Promise<number> {
	const link = page.getByRole('link', { name: 'Ada Lovelace' }).element();
	return link.getBoundingClientRect().height;
}

/*
 * #1843, the brief's Density section: a row is 40px when every input is
 * fine and holds a 44px target when any input can tap, and the row link is
 * always the row's height less its 1px rule. Chromium's touch emulation is
 * what makes `(any-pointer: coarse)` match in the headless runner; the
 * spec checks the media query itself before it measures, so a runner that
 * ignored the emulation fails here rather than passing on the fine row.
 */
// Chromium's touch emulation, through the Playwright provider's session:
// `vitest/browser` alone declares a session with no `send`.
async function emulateTouch(isEnabled: boolean): Promise<void> {
	const session: CDPSession = cdp();
	await session.send('Emulation.setTouchEmulationEnabled', { enabled: isEnabled, maxTouchPoints: 1 });
}

describe('a target in a table row (#1843)', () => {
	afterEach(async () => {
		await emulateTouch(false);
	});

	it('is the 40px row less its rule with a fine pointer', async () => {
		const { container } = await setup({ rowHref: (row) => `/clients/${row.name}` });

		expect(matchMedia('(any-pointer: coarse)').matches).toBe(false);
		expect(await rowLinkHeight()).toBe(ROW_TARGET);
		expect(firstRow(container).getBoundingClientRect().height).toBe(ROW_HEIGHT);
	});

	it('is 44px, and the row 44px plus its rule, when any input can tap', async () => {
		await emulateTouch(true);
		const { container } = await setup({ rowHref: (row) => `/clients/${row.name}` });

		expect(matchMedia('(any-pointer: coarse)').matches).toBe(true);
		expect(await rowLinkHeight()).toBe(COARSE_ROW_TARGET);
		expect(firstRow(container).getBoundingClientRect().height).toBe(COARSE_ROW_HEIGHT);
	});
});

/*
 * #508, ADR-0024: below the frame's own content floor, DataTable renders
 * one <dl> per row instead of a <table> that would scroll the whole
 * document sideways. `.table-view`/`.record-view` are queried with
 * `querySelector` rather than an accessible query -- the sanctioned
 * exception in svelte-tests.md's rule 1: both trees carry the same
 * accessible content, and which one CSS hides is exactly the fact under
 * test, so a role/text query can't tell them apart on its own.
 *
 * setup() always pins WIDE first (see the comment above it), so every
 * narrow case here sets the viewport back down AFTER setup() rather than
 * before it -- setting it before would just get overridden.
 */
describe('the record view (#508, ADR-0024)', () => {
	it('shows the record view and hides the table when the container is narrower than the content floor', async () => {
		const { container } = await setup();
		await page.viewport(...NARROW);

		expect(getComputedStyle(container.querySelector('.table-view')!).display).toBe('none');
		expect(getComputedStyle(container.querySelector('.record-view')!).display).not.toBe('none');
		expect(container.querySelectorAll(':scope .record-view dl')).toHaveLength(rows.length);
	});

	it('shows the table and hides the record view when the container is wide enough', async () => {
		const { container } = await setup();

		expect(getComputedStyle(container.querySelector('.table-view')!).display).not.toBe('none');
		expect(getComputedStyle(container.querySelector('.record-view')!).display).toBe('none');
	});

	it('is driven by the frame width, not the viewport: it stacks at a wide viewport when its parent is narrow', async () => {
		await page.viewport(...WIDE);
		const parent = document.createElement('div');
		parent.style.inlineSize = '300px';
		document.body.append(parent);
		try {
			const { container } = await render(
				DataTable<Row>,
				{ columns, rows, emptyMessage: 'No records yet.' },
				{ baseElement: parent }
			);

			expect(getComputedStyle(container.querySelector('.table-view')!).display).toBe('none');
			expect(getComputedStyle(container.querySelector('.record-view')!).display).not.toBe('none');
		} finally {
			parent.remove();
		}
	});

	/*
	 * #1945: a route whose table needs more room than this component's own
	 * floor keeps the records past it, from its own containment context.
	 * The two properties are the whole of that contract, so this sets them
	 * on a host the way a route's rule does.
	 */
	it('keeps the record view past its own floor while its host asks for it', async () => {
		await page.viewport(...WIDE);
		const host = document.createElement('div');
		host.style.setProperty('--data-table-table-display', 'none');
		host.style.setProperty('--data-table-records-display', 'grid');
		document.body.append(host);
		try {
			const { container } = await render(
				DataTable<Row>,
				{ columns, rows, emptyMessage: 'No records yet.' },
				{ baseElement: host }
			);

			expect(getComputedStyle(container.querySelector('.table-view')!).display).toBe('none');
			expect(getComputedStyle(container.querySelector('.record-view')!).display).toBe('grid');
		} finally {
			host.remove();
		}
	});

	/*
	 * #2842: between a card's width and the table's floor the records sit
	 * in as many columns as the frame holds. The DOM stays the list's
	 * order, so each record comes after the one before it reading across
	 * and then down, and Tab follows the same order.
	 */
	it('lays records out in two columns in a frame that holds two, in list order', async () => {
		await page.viewport(...WIDE);
		const parent = document.createElement('div');
		parent.style.inlineSize = '800px';
		document.body.append(parent);
		try {
			const four: Row[] = ['Ada', 'Grace', 'Katherine', 'Margaret'].map((name) => ({ name, status: 'Active' }));
			const { container } = await render(
				DataTable<Row>,
				{ columns, rows: four, emptyMessage: 'No records yet.' },
				{ baseElement: parent }
			);
			const records = [...container.querySelectorAll<HTMLElement>(':scope .record-view .record')];
			const rects = records.map((record) => record.getBoundingClientRect());
			const rectAt = (index: number) => defined(rects[index]);

			expect(records.map((record) => record.querySelector('.record-title')?.textContent)).toEqual(['Ada', 'Grace', 'Katherine', 'Margaret']);
			expect(rectAt(1).top).toBe(rectAt(0).top);
			expect(rectAt(1).left).toBeGreaterThan(rectAt(0).right - 1);
			expect(rectAt(2).top).toBeGreaterThan(rectAt(0).bottom - 1);
			expect(rectAt(2).left).toBe(rectAt(0).left);
			expect(rectAt(3).left).toBe(rectAt(1).left);
		} finally {
			parent.remove();
		}
	});

	it('keeps one column of records in a frame that holds one', async () => {
		await page.viewport(...WIDE);
		const parent = document.createElement('div');
		parent.style.inlineSize = '320px';
		document.body.append(parent);
		try {
			const { container } = await render(
				DataTable<Row>,
				{ columns, rows, emptyMessage: 'No records yet.' },
				{ baseElement: parent }
			);
			const rects = [...container.querySelectorAll<HTMLElement>(':scope .record-view .record')].map((record) => record.getBoundingClientRect());
			const first = defined(rects[0]);
			const second = defined(rects[1]);

			expect(second.left).toBe(first.left);
			expect(second.top).toBeGreaterThan(first.bottom - 1);
		} finally {
			parent.remove();
		}
	});

	/*
	 * #2022: a record is a card whose first column is its title, and the
	 * rest of its columns are the list under it.
	 */
	it('titles each record with its first column and lists the rest under it', async () => {
		const { container } = await setup();
		await page.viewport(...NARROW);

		const firstRecord = defined(container.querySelector(':scope .record-view .record'));
		expect(firstRecord.querySelector('.record-title')?.textContent).toBe('Ada Lovelace');
		expect(firstRecord.querySelector('dt')?.textContent).toBe('Status');
		expect(firstRecord.querySelector('dd')?.textContent).toBe('Active');
	});

	it("draws a first column's own snippet as the title, told it is the record view", async () => {
		const viewSnippet = createRawSnippet<[Row, DataTableView]>((_row, view) => ({
			render: () => `<span data-testid="column-content">${view()}</span>`
		}));
		const viewColumns = [{ label: 'Name', accessor: (row: Row) => row.name, content: viewSnippet }, defined(columns[1])];
		const { container } = await setup({ columns: viewColumns });
		await page.viewport(...NARROW);

		const firstRecord = defined(container.querySelector(':scope .record-view .record'));
		expect(firstRecord.querySelector(':scope .record-title [data-testid="column-content"]')?.textContent).toBe(
			'record'
		);
	});

	it('leaves out a row whose value is empty', async () => {
		const { container } = await setup({
			rows: [
				{ name: 'Ada Lovelace', status: '' },
				{ name: 'Grace Hopper', status: 'Inactive' }
			]
		});
		await page.viewport(...NARROW);

		const records = container.querySelectorAll(':scope .record-view .record');
		const first = defined(records[0]);
		const second = defined(records[1]);
		expect(first.querySelector('dl')).toBeNull();
		expect(second.querySelector('dt')?.textContent).toBe('Status');
	});

	it('puts the row actions at the foot of the card, not in its list', async () => {
		const { container } = await setup({ rowActions: { label: 'Actions', onRemove: vi.fn() } });
		await page.viewport(...NARROW);

		const firstRecord = defined(container.querySelector(':scope .record-view .record'));
		expect([...firstRecord.querySelectorAll('dt')].map((term) => term.textContent)).toEqual(['Status']);
		expect(firstRecord.lastElementChild?.querySelector('button')?.textContent).toBe('Remove');
	});

	it('keeps rowHref reachable in the record view', async () => {
		const { container } = await setup({ rowHref: (row) => `/clients/${row.name}` });
		await page.viewport(...NARROW);

		const recordView = page.elementLocator(container.querySelector('.record-view')!);
		const link = recordView.getByRole('link', { name: 'Ada Lovelace' });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveAttribute('href', '/clients/Ada Lovelace');
	});

	// #905: the record view renders the same cell snippet as the <table>,
	// so the linked first column carries its instant here too.
	it('keeps a linked first column its ISO instant in the record view', async () => {
		const { container } = await setup({
			columns: linkedDatetimeColumns,
			rowHref: (row) => `/clients/${row.name}`
		});
		await page.viewport(...NARROW);

		const recordView = page.elementLocator(container.querySelector('.record-view')!);
		const link = recordView.getByRole('link', { name: 'Ada Lovelace' });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveAttribute('href', '/clients/Ada Lovelace');

		const time = container.querySelector(':scope .record-view time')!;
		expect(time).toHaveAttribute('datetime', LINKED_INSTANT);
		expect(time.querySelector('a')).toHaveAttribute('href', '/clients/Ada Lovelace');
	});

	it('renders the row link and not the snippet for a content first column in the record view', async () => {
		const { container } = await setup({
			columns: linkedContentColumns,
			rowHref: (row) => `/clients/${row.name}`
		});
		await page.viewport(...NARROW);

		const recordView = page.elementLocator(container.querySelector('.record-view')!);
		await expect.element(recordView.getByRole('link', { name: 'Ada Lovelace' })).toBeVisible();
		expect(container.querySelector('[data-testid="column-content"]')).toBeNull();
	});

	it('keeps rowActions present and operable in the record view', async () => {
		const onRemove = vi.fn();
		const { container } = await setup({ rowActions: { label: 'Actions', onRemove } });
		await page.viewport(...NARROW);

		const recordView = page.elementLocator(container.querySelector('.record-view')!);
		const buttons = recordView.getByRole('button', { name: 'Remove' });
		await expect.element(buttons.nth(0)).toBeVisible();
		await buttons.nth(1).click();

		expect(onRemove).toHaveBeenCalledExactlyOnceWith(rows[1]);
	});
});

describe('rows grouped under a heading (#2867)', () => {
	const grouped: Row[] = [
		{ name: 'Ada Lovelace', status: 'Active' },
		{ name: 'Grace Hopper', status: 'Active' },
		{ name: 'Katherine Johnson', status: 'Inactive' },
		{ name: 'Dorothy Vaughan', status: 'Active' }
	];
	const rowGroup = (row: Row) => ({ key: row.status, label: `${row.status} Clients` });

	async function setupGrouped(properties: Record<string, unknown> = {}) {
		await page.viewport(...WIDE);
		return render(DataTable<Row>, { columns, rows: grouped, emptyMessage: 'None.', rowGroup, ...properties });
	}

	it('draws one tbody per run of rows, opened by a row group header across every column', async () => {
		const { container } = await setupGrouped();

		const bodies = [...container.querySelectorAll(':scope .table-view > tbody')];
		expect(bodies.map((body) => body.querySelectorAll('tr').length)).toEqual([3, 2, 2]);
		const headings = [...container.querySelectorAll(':scope .table-view th[scope="rowgroup"]')];
		expect(headings.map((heading) => heading.textContent)).toEqual([
			'Active Clients',
			'Inactive Clients',
			'Active Clients'
		]);
		expect(headings.every((heading) => heading.getAttribute('colspan') === '2')).toBe(true);
		await expect.element(page.elementLocator(defined(headings[1]))).toBeVisible();
	});

	it('marks the ordering column, and only it, with aria-sort', async () => {
		await setupGrouped({ rowGroup: undefined, orderedBy: { column: 'Status', direction: 'descending' } });

		await expect.element(page.getByRole('columnheader', { name: 'Status' })).toHaveAttribute('aria-sort', 'descending');
		await expect.element(page.getByRole('columnheader', { name: 'Name' })).not.toHaveAttribute('aria-sort');
	});

	it('marks no column when the table has no orderedBy', async () => {
		await setupGrouped({ rowGroup: undefined });

		await expect.element(page.getByRole('columnheader', { name: 'Status' })).not.toHaveAttribute('aria-sort');
	});

	describe('sortable headings (#2955)', () => {
		const sortOrders = [
			{ order: '', column: 'Name', direction: 'ascending' as const },
			{ order: 'status', column: 'Status', direction: 'ascending' as const },
			{ order: 'status-desc', column: 'Status', direction: 'descending' as const }
		];

		it('draws a button in the heading of a column that has an order, and none for one that has not', async () => {
			await setupGrouped({
				rowGroup: undefined,
				sortOrders: sortOrders.slice(1),
				onSort: vi.fn(),
				orderedBy: { column: 'Name', direction: 'ascending' }
			});

			await expect.element(page.getByRole('columnheader', { name: 'Status' }).getByRole('button')).toBeVisible();
			await expect.element(page.getByRole('columnheader', { name: 'Name' }).getByRole('button')).not.toBeInTheDocument();
		});

		it('keeps the sorted column’s button, unavailable, when it has no order to move to', async () => {
			const onSort = vi.fn();
			await setupGrouped({ rowGroup: undefined, sortOrders, onSort, orderedBy: { column: 'Name', direction: 'ascending' } });

			const button = page.getByRole('columnheader', { name: 'Name' }).getByRole('button');
			await expect.element(button).toHaveAttribute('aria-disabled', 'true');
			await button.click({ force: true });
			expect(onSort).not.toHaveBeenCalled();
		});

		it('does nothing while the list is busy', async () => {
			const onSort = vi.fn();
			await setupGrouped({
				rowGroup: undefined,
				sortOrders,
				onSort,
				isBusy: true,
				orderedBy: { column: 'Name', direction: 'ascending' }
			});

			await page.getByRole('columnheader', { name: 'Status' }).getByRole('button').click({ force: true });
			expect(onSort).not.toHaveBeenCalled();
		});

		it('asks for the order the press leads to, and the opposite once the rows are in order by the column', async () => {
			const onSort = vi.fn();
			const { rerender } = await setupGrouped({
				rowGroup: undefined,
				sortOrders,
				onSort,
				orderedBy: { column: 'Name', direction: 'ascending' }
			});

			await page.getByRole('columnheader', { name: 'Status' }).getByRole('button').click();
			expect(onSort).toHaveBeenLastCalledWith('status');

			await rerender({ orderedBy: { column: 'Status', direction: 'ascending' } });
			await page.getByRole('columnheader', { name: 'Status' }).getByRole('button').click();
			expect(onSort).toHaveBeenLastCalledWith('status-desc');
		});

		it('draws no buttons without an onSort', async () => {
			await setupGrouped({ rowGroup: undefined, sortOrders });

			await expect.element(page.getByRole('button', { name: 'Status' })).not.toBeInTheDocument();
		});

		it('does not open the row when a heading is pressed', async () => {
			const onSort = vi.fn();
			await setupGrouped({
				rowGroup: undefined,
				sortOrders,
				onSort,
				rowHref: () => '#row',
				orderedBy: { column: 'Name', direction: 'ascending' }
			});

			await page.getByRole('columnheader', { name: 'Status' }).getByRole('button').click();

			expect(location.hash).not.toBe('#row');
		});
	});

	it('spans the actions column too', async () => {
		const { container } = await setupGrouped({
			rowActions: { label: 'Actions', content: removeActionSnippet(() => {}) }
		});

		expect(container.querySelector(':scope .table-view th[scope="rowgroup"]')).toHaveAttribute('colspan', '3');
	});

	it('draws no heading and one tbody when no rowGroup is given', async () => {
		const { container } = await setupGrouped({ rowGroup: undefined });

		expect(container.querySelectorAll(':scope .table-view > tbody')).toHaveLength(1);
		expect(container.querySelector(':scope .group-heading')).toBeNull();
		expect(container.querySelector(':scope .group-title')).toBeNull();
	});

	it('keeps a run under its one heading when a later page continues it, and moves focus to the first new row', async () => {
		const added: Row = { name: 'Mary Jackson', status: 'Active' };
		const onLoadMore = vi.fn();
		const first = grouped.slice(0, 2);
		const { rerender, container } = await setupGrouped({ rows: first, hasMore: true, onLoadMore });
		onLoadMore.mockImplementation(() => void rerender({ rows: [...first, added], hasMore: false }));

		await page.getByRole('button', { name: 'Load more' }).click();

		await expect.poll(() => document.activeElement?.textContent).toContain('Mary Jackson');
		expect(container.querySelectorAll(':scope .table-view .group-heading')).toHaveLength(1);
		expect(document.activeElement).toHaveAttribute('data-row-index', '2');
	});

	it('moves focus to a new row that opens a group', async () => {
		const added: Row = { name: 'Mary Jackson', status: 'Inactive' };
		const onLoadMore = vi.fn();
		const first = grouped.slice(0, 2);
		const { rerender, container } = await setupGrouped({ rows: first, hasMore: true, onLoadMore });
		onLoadMore.mockImplementation(() => void rerender({ rows: [...first, added], hasMore: false }));

		await page.getByRole('button', { name: 'Load more' }).click();

		await expect.poll(() => document.activeElement?.textContent).toContain('Mary Jackson');
		expect(container.querySelectorAll(':scope .table-view .group-heading')).toHaveLength(2);
		expect(document.activeElement).toHaveClass('opens-group');
	});

	it('draws each heading above its cards in the record view at the level the page passes', async () => {
		const { container } = await setupGrouped({ groupHeadingLevel: 3 });
		await page.viewport(...NARROW);

		const recordView = container.querySelector('.record-view')!;
		const headings = [...recordView.querySelectorAll(':scope > h3')];
		expect(headings.map((heading) => heading.textContent)).toEqual([
			'Active Clients',
			'Inactive Clients',
			'Active Clients'
		]);
		expect(recordView.querySelectorAll(':scope > .record')).toHaveLength(4);
		await expect.element(page.getByRole('heading', { level: 3, name: 'Inactive Clients' })).toBeVisible();
	});

	it('draws the record view headings as level 2 by default', async () => {
		await setupGrouped();
		await page.viewport(...NARROW);

		await expect.element(page.getByRole('heading', { level: 2, name: 'Inactive Clients' })).toBeVisible();
	});
});

/*
 * #2888: a click anywhere on a row follows the row's one link. The link is
 * still the only control: a click that lands on it, on a control inside the
 * row, or on the reader's own selection is left alone.
 */
const linkOfRow = (row: Row) => `/clients/${row.name}`;
const ROW_TARGET_ACTIONS = { label: 'Actions', onRemove: () => {} };

const namedStatusColumns = [
	{ label: 'Name', accessor: (row: Row) => row.name },
	{ label: 'Status', accessor: (row: Row) => row.status }
];

function followLinksNowhere() {
	const followed: string[] = [];
	const hold = (event: MouseEvent) => {
		const link = event.target instanceof Element ? event.target.closest('a') : undefined;
		if (!link) return;
		event.preventDefault();
		followed.push(link.getAttribute('href')!);
	};
	document.addEventListener('click', hold);
	return { followed, stop: () => document.removeEventListener('click', hold) };
}

function cellOf(text: string) {
	return page.getByRole('cell', { name: text, exact: true });
}

describe('DataTable.svelte whole-row click target (#2888)', () => {
	let held: ReturnType<typeof followLinksNowhere> | undefined;

	afterEach(() => {
		held?.stop();
		vi.restoreAllMocks();
		getSelection()?.removeAllRanges();
	});

	async function setupRowTarget(options: SetupOptions = {}) {
		held = followLinksNowhere();
		const opened = vi.spyOn(globalThis, 'open').mockReturnValue(globalThis as Window & typeof globalThis);
		const { container } = await setup({ rowHref: linkOfRow, ...options });
		return { container, followed: held.followed, opened };
	}

	it('follows the row link once from a click on any cell of the row', async () => {
		const { followed } = await setupRowTarget();

		await cellOf('Active').click();

		expect(followed).toEqual(['/clients/Ada Lovelace']);
	});

	it('follows the link once when the click is on the link itself', async () => {
		const { followed } = await setupRowTarget();

		await page.getByRole('link', { name: 'Grace Hopper' }).click();

		expect(followed).toEqual(['/clients/Grace Hopper']);
	});

	it('hands the row a hook to its one link, and gives the row no role and no tab stop', async () => {
		const { container } = await setupRowTarget();

		const rowsOfTable = container.querySelectorAll(':scope .table-view > tbody > tr');
		expect(container.querySelectorAll(':scope .table-view [data-row-link]')).toHaveLength(rows.length);
		for (const row of rowsOfTable) {
			expect(row.hasAttribute('role')).toBe(false);
			expect(row.hasAttribute('tabindex')).toBe(false);
			expect(row.querySelectorAll(':scope [data-row-link]')).toHaveLength(1);
		}
	});

	it('ignores a click after the first of a double-click, so a word can be selected', async () => {
		const { followed } = await setupRowTarget();

		await cellOf('Active').dblClick();

		expect(followed).toHaveLength(1);
	});

	it('ignores a press that moved, so a drag across the row only selects', async () => {
		const { followed } = await setupRowTarget();

		await userEvent.dragAndDrop(page.getByRole('rowheader', { name: 'Ada Lovelace' }).element(), cellOf('Active').element());

		expect(followed).toEqual([]);
	});

	it('ignores a click that began on a selection inside the row', async () => {
		const { followed } = await setupRowTarget();
		getSelection()!.selectAllChildren(cellOf('Active').element());

		await cellOf('Active').click();

		expect(followed).toEqual([]);
	});

	it('is not held up by a selection in another row', async () => {
		const { followed } = await setupRowTarget();
		getSelection()!.selectAllChildren(cellOf('Inactive').element());

		await cellOf('Active').click();

		expect(followed).toEqual(['/clients/Ada Lovelace']);
	});

	it('leaves a click that something else has already handled', async () => {
		const { followed } = await setupRowTarget();
		cellOf('Active')
			.element()
			.addEventListener('click', (event) => event.preventDefault());

		await cellOf('Active').click();

		expect(followed).toEqual([]);
	});

	it('leaves a link in another cell to itself, and does not follow the row as well', async () => {
		const { followed } = await setupRowTarget({ columns: linkContentColumns });

		await page.getByRole('link', { name: 'Blocked email addresses' }).first().click();

		expect(followed).toEqual(['/settings/blocked-addresses']);
	});

	it('leaves the row actions to themselves: a button, and the cell around it', async () => {
		const onRemove = vi.fn();
		const { container, followed } = await setupRowTarget({ rowActions: { label: 'Actions', onRemove } });

		await page.getByRole('button', { name: 'Remove' }).first().click();
		// The cell has no accessible handle apart from its button: case 2 of the spec rules.
		const actionsCell = container.querySelector(':scope .table-view td.actions') as HTMLElement;
		await page.elementLocator(actionsCell).click({ position: { x: 2, y: 2 } });

		expect(onRemove).toHaveBeenCalledOnce();
		expect(followed).toEqual([]);
	});

	it('draws the pointer over the row and not over the row actions', async () => {
		const { container } = await setupRowTarget({ rowActions: ROW_TARGET_ACTIONS });

		expect(getComputedStyle(container.querySelector(':scope .table-view tbody tr')!).cursor).toBe('pointer');
		expect(getComputedStyle(container.querySelector(':scope .table-view td.actions')!).cursor).toBe('default');
	});

	it('draws no pointer and follows nothing on a row with no link', async () => {
		const { container, followed } = await setupRowTarget({ rowHref: undefined });

		await cellOf('Active').click();

		expect(followed).toEqual([]);
		expect(getComputedStyle(container.querySelector(':scope .table-view tbody tr')!).cursor).not.toBe('pointer');
	});

	it('finds the row only as far as the row: a table inside a closed disclosure still follows', async () => {
		const { followed } = await setupRowTarget({ disclosure: 'All Clients' });
		await page.getByText('All Clients').click();

		await cellOf('Active').click();

		expect(followed).toEqual(['/clients/Ada Lovelace']);
	});

	const newTabClicks: [string, { modifiers?: ('Control' | 'Shift' | 'Meta')[]; button?: 'middle' }][] = [
		['Control', { modifiers: ['Control'] }],
		['Shift', { modifiers: ['Shift'] }],
		['Meta', { modifiers: ['Meta'] }],
		['a middle click', { button: 'middle' }]
	];

	it.each(newTabClicks)('opens the link in a new tab on %s, with no opener', async (_name, click) => {
		const { followed, opened } = await setupRowTarget();

		await cellOf('Active').click(click);

		expect(opened).toHaveBeenCalledOnce();
		expect(opened).toHaveBeenCalledWith(expect.stringContaining('/clients/Ada%20Lovelace'), '_blank', 'noopener');
		expect(followed).toEqual([]);
	});

	it('leaves a modified click on the link itself to the browser', async () => {
		const { opened } = await setupRowTarget();

		await page.getByRole('link', { name: 'Ada Lovelace' }).click({ modifiers: ['Control'] });
		await page.getByRole('link', { name: 'Ada Lovelace' }).click({ button: 'middle' });

		expect(opened).not.toHaveBeenCalled();
	});

	it('does not open a new tab from a modified click on the row actions', async () => {
		const { container, opened } = await setupRowTarget({ rowActions: ROW_TARGET_ACTIONS });
		const actionsCell = container.querySelector(':scope .table-view td.actions') as HTMLElement;

		await page.elementLocator(actionsCell).click({ position: { x: 2, y: 2 }, modifiers: ['Control'] });
		await page.elementLocator(actionsCell).click({ position: { x: 2, y: 2 }, button: 'middle' });

		expect(opened).not.toHaveBeenCalled();
	});

	it('does not follow the row on an Alt click', async () => {
		const { followed, opened } = await setupRowTarget();

		await cellOf('Active').click({ modifiers: ['Alt'] });

		expect(followed).toEqual([]);
		expect(opened).not.toHaveBeenCalled();
	});

	async function setupCard() {
		const made = await setupRowTarget({ rowActions: ROW_TARGET_ACTIONS, caption: 'People' });
		await page.viewport(...NARROW);
		// Both trees hold the same text, and only one is displayed: case 1 of the spec rules.
		const card = made.container.querySelector(':scope .record-view .record') as HTMLElement;
		return { ...made, card };
	}

	describe('as a card', () => {
		it('follows the card link from a click on its field', async () => {
			const { card, followed } = await setupCard();

			await page.elementLocator(card.querySelector(':scope dd')!).click();

			expect(followed).toEqual(['/clients/Ada Lovelace']);
		});

		it('leaves the card actions alone, and draws no pointer over them', async () => {
			const { card, followed } = await setupCard();
			const actions = card.querySelector(':scope .record-actions') as HTMLElement;

			await page.elementLocator(actions).click({ position: { x: 2, y: 2 } });

			expect(followed).toEqual([]);
			expect(getComputedStyle(card).cursor).toBe('pointer');
			expect(getComputedStyle(actions).cursor).toBe('default');
		});

		it('draws the table row hover cue on the card', async () => {
			const { card } = await setupCard();
			const rest = getComputedStyle(card).backgroundColor;

			await page.elementLocator(card.querySelector(':scope dd')!).hover();

			expect(getComputedStyle(card).backgroundColor).not.toBe(rest);
		});
	});
});

describe('DataTable.svelte row link name is the caller’s (#2864)', () => {
	const sameClientTwice: Row[] = [
		{ name: 'Ada Lovelace', status: 'Mon 9am' },
		{ name: 'Ada Lovelace', status: 'Tue 9am' }
	];

	function setupNamed(options: SetupOptions = {}) {
		return setup({
			columns: namedStatusColumns,
			rows: sameClientTwice,
			rowHref: linkOfRow,
			rowLinkLabel: (row) => `${row.name}, ${row.status}`,
			...options
		});
	}

	it('names each row of one Client by its own fact, so a list of links tells them apart', async () => {
		await setupNamed();

		await expect.element(page.getByRole('link', { name: 'Ada Lovelace, Mon 9am', exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Ada Lovelace, Tue 9am', exact: true })).toBeVisible();
	});

	it('hears every cell, the fact the link names too', async () => {
		await setupNamed();

		await expect.element(cellOf('Mon 9am')).toBeVisible();
		await expect.element(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();
	});

	it('hears the fact in the cell when the row has no link', async () => {
		await setupNamed({ rowHref: undefined, rowLinkLabel: undefined });

		await expect.element(cellOf('Mon 9am')).toBeVisible();
	});

	it('hears the label and value of every compact card field', async () => {
		const { container } = await setupNamed({
			columns: [
				{ label: 'Name', accessor: (row: Row) => row.name },
				{ label: 'Kind', accessor: () => 'Prenatal' },
				{ label: 'Status', accessor: (row: Row) => row.status },
				{ label: 'Where', accessor: () => 'Home' }
			],
			recordLayout: 'compact'
		});
		await page.viewport(...NARROW);

		const labels = container.querySelectorAll(':scope .record-view .record:first-child .visually-hidden');
		expect([...labels].map((label) => label.textContent)).toEqual(['Kind: ', 'Status: ', 'Where: ']);
		expect(container.querySelector(':scope .record-view .record:first-child .visually-hidden[aria-hidden]')).toBeNull();
		expect(container.querySelector(':scope .record-view .record:first-child .compact-separator')!.getAttribute('aria-hidden')).toBe('true');
	});

	it('leaves a list card’s own label and value heard', async () => {
		const { container } = await setupNamed({ recordLayout: 'list' });
		await page.viewport(...NARROW);

		expect(container.querySelector(':scope .record-view .record dd [aria-hidden="true"]')).toBeNull();
	});
});

// #2755: a row's opened detail (the Engagement's Visit forms) is drawn
// straight under that row, in whichever tree the frame is showing, and
// never in the hidden one.
function detailSnippet() {
	return createRawSnippet<[Row, DataTableView]>((row, view) => ({
		render: () => `<p>Detail for ${row().name}, ${view()}</p>`
	}));
}

async function setupRowDetail() {
	await page.viewport(...WIDE);
	await render(DataTable<Row>, {
		columns,
		rows,
		emptyMessage: 'No records yet.',
		rowDetail: { isOpen: (row: Row) => row.name === 'Ada Lovelace', content: detailSnippet() }
	});
}

describe('a row detail (#2755)', () => {
	it("draws the open row's detail under its row in the table", async () => {
		await setupRowDetail();

		await expect.element(page.getByText('Detail for Ada Lovelace, table')).toBeVisible();
		expect(page.getByText('Detail for Ada Lovelace, record').query()).toBeNull();
		expect(page.getByText(/Detail for Grace Hopper/).query()).toBeNull();
	});

	it('draws it under a row that also has actions', async () => {
		await page.viewport(...WIDE);
		await render(DataTable<Row>, {
			columns,
			rows,
			emptyMessage: 'No records yet.',
			rowActions: { label: 'Actions', content: removeActionSnippet(() => {}) },
			rowDetail: { isOpen: (row: Row) => row.name === 'Ada Lovelace', content: detailSnippet() }
		});

		await expect.element(page.getByText('Detail for Ada Lovelace, table')).toBeVisible();
	});

	it('draws it under the card when the table is hidden from the first paint', async () => {
		await page.viewport(...NARROW);
		await render(DataTable<Row>, {
			columns,
			rows,
			emptyMessage: 'No records yet.',
			rowDetail: { isOpen: (row: Row) => row.name === 'Ada Lovelace', content: detailSnippet() }
		});

		await expect.element(page.getByText('Detail for Ada Lovelace, record')).toBeVisible();
		expect(page.getByText('Detail for Ada Lovelace, table').query()).toBeNull();
	});

	it('draws it under the card in the record view, and only there', async () => {
		await setupRowDetail();
		await page.viewport(...NARROW);

		await expect.element(page.getByText('Detail for Ada Lovelace, record')).toBeVisible();
		await expect.poll(() => page.getByText('Detail for Ada Lovelace, table').query()).toBeNull();
	});
});

// #3034: a press anywhere on a row opens its detail, on top of the row's own
// button, which is the keyboard's way to the same thing.
async function setupToggle(onToggle: (row: Row) => void) {
	await page.viewport(...WIDE);
	await render(DataTable<Row>, {
		columns,
		rows,
		emptyMessage: 'No records yet.',
		rowActions: {
			label: 'Details',
			isAtEnd: true,
			content: createRawSnippet<[Row]>((row) => ({ render: () => `<button type="button">Details ${row().name}</button>` }))
		},
		rowDetail: { isOpen: () => false, content: detailSnippet(), onToggle, isTinted: true }
	});
}

describe('a row that opens on a press (#3034)', () => {
	it('calls onToggle with the row that was pressed', async () => {
		const onToggle = vi.fn();
		await setupToggle(onToggle);

		await page.getByText('Inactive').first().click();

		expect(onToggle).toHaveBeenCalledOnce();
		expect(onToggle).toHaveBeenCalledWith(rows[1]);
	});

	it('does not toggle on a press of the row’s own button, which is the keyboard’s way in', async () => {
		const onToggle = vi.fn();
		await setupToggle(onToggle);

		await page.getByRole('button', { name: 'Details Ada Lovelace' }).click();

		expect(onToggle).not.toHaveBeenCalled();
	});

	it('does not toggle on a press that ends a drag across the row', async () => {
		const onToggle = vi.fn();
		await setupToggle(onToggle);
		const cell = page.getByText('Inactive').first().element();
		const box = cell.getBoundingClientRect();

		cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: box.left, clientY: box.top }));
		cell.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: box.left + 40, clientY: box.top, detail: 1 }));

		expect(onToggle).not.toHaveBeenCalled();
	});

	it('does not toggle on a modified or repeated click', async () => {
		const onToggle = vi.fn();
		await setupToggle(onToggle);
		const cell = page.getByText('Inactive').first().element();

		cell.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true, detail: 1 }));
		cell.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
		cell.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 1, detail: 1 }));

		expect(onToggle).not.toHaveBeenCalled();
	});

	it('does not toggle while text in the row is selected', async () => {
		const onToggle = vi.fn();
		await setupToggle(onToggle);
		const cell = page.getByText('Inactive').first().element();
		getSelection()!.selectAllChildren(cell);

		cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		cell.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

		expect(onToggle).not.toHaveBeenCalled();
	});

	it('toggles from a card too, when the table is hidden', async () => {
		const onToggle = vi.fn();
		await setupToggle(onToggle);
		await page.viewport(...NARROW);

		await page.getByText('Active', { exact: true }).last().click();

		expect(onToggle).toHaveBeenCalledWith(rows[0]);
	});

	it('draws an open detail on a tinted ground when asked, and an actions column at the row’s end', async () => {
		await page.viewport(...WIDE);
		const { container } = await render(DataTable<Row>, {
			columns,
			rows,
			emptyMessage: 'No records yet.',
			rowActions: { label: 'Details', isAtEnd: true, content: removeActionSnippet(vi.fn()) },
			rowDetail: { isOpen: (row: Row) => row.name === 'Ada Lovelace', content: detailSnippet(), isTinted: true }
		});

		expect(container.querySelector('tr.row-detail.tinted')).not.toBeNull();
		expect(container.querySelector('th.actions.at-end')).not.toBeNull();
		expect(container.querySelector('td.actions.at-end')).not.toBeNull();
	});

	it('draws a content-made action at the head of a compact card', async () => {
		const { container } = await render(DataTable<Row>, {
			columns,
			rows,
			emptyMessage: 'No records yet.',
			rowActions: {
				label: 'Details',
				isAtEnd: true,
				content: createRawSnippet<[Row, DataTableView]>((row, view) => ({ render: () => `<button type="button" data-view="${view()}">${row().name}</button>` }))
			},
			recordLayout: 'compact'
		});
		await page.viewport(...NARROW);

		const head = container.querySelector<HTMLElement>(':scope .record-view .record .record-head')!;
		expect(head.querySelector<HTMLElement>(':scope .record-head-end button')!.dataset.view).toBe('record');
	});

	it('takes the frame’s whole width when asked to fill it', async () => {
		await page.viewport(...WIDE);
		const { container } = await render(DataTable<Row>, { columns, rows, emptyMessage: 'No records yet.', isFilling: true });
		const table = container.querySelector('table.table-view') as HTMLElement;
		const frame = container.querySelector('.frame') as HTMLElement;

		expect(Math.round(table.getBoundingClientRect().width)).toBe(Math.round(frame.getBoundingClientRect().width));
	});
});
