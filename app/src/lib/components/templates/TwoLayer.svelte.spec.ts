import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import TwoLayer from './TwoLayer.svelte';

const WIDE = [1440, 900] as const;
const NARROW = [390, 844] as const;

const list = createRawSnippet(() => ({
	render: () =>
		'<ul><li><a href="/invoices/1" aria-current="true">Persephone Adeyemi-Wollstonecraft</a></li><li><a href="/invoices/2">Millie Boyd</a></li></ul>'
}));
const detail = createRawSnippet(() => ({ render: () => '<h2>Invoice 1042</h2>' }));
const nothingChosen = createRawSnippet(() => ({ render: () => '<p>Pick an Invoice.</p>' }));
const actions = createRawSnippet(() => ({ render: () => '<a href="/new">New invoice</a>' }));
const intro = createRawSnippet(() => ({ render: () => '<p>December 15 to January 18</p>' }));

async function setup({
	viewport = WIDE,
	hasSelection = true,
	isEmpty = false,
	withNothingChosen = false,
	isTitleFoldedWhenChosen = false,
	read,
	pendingIntro
}: {
	viewport?: readonly [number, number];
	hasSelection?: boolean;
	isEmpty?: boolean;
	withNothingChosen?: boolean;
	isTitleFoldedWhenChosen?: boolean;
	read?: { status: 'loading'; label: string } | { status: 'failed'; message: string };
	pendingIntro?: typeof intro;
} = {}) {
	await page.viewport(...viewport);
	return render(TwoLayer, { props: {
		title: 'Invoices',
		actions,
		intro,
		list,
		detail,
		nothingChosen: withNothingChosen ? nothingChosen : undefined,
		hasSelection,
		isEmpty,
		isTitleFoldedWhenChosen,
		listHref: '/invoices',
		listLabel: 'All invoices',
		read,
		pendingIntro,
		serviceName: 'DoulaCloud'
	} });
}


// Whether a person can see the element: the point at its center lands on it.
function isDrawn(element: Element): boolean {
	const box = element.getBoundingClientRect();
	const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
	return hit !== null && element.contains(hit);
}

describe('TwoLayer, wide', () => {
	it('heads the list with the page heading, its action and its line', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'New invoice' })).toBeVisible();
		await expect.element(page.getByText('December 15 to January 18')).toBeVisible();
	});

	it('draws the list beside the panel', async () => {
		await setup();

		const listEntry = page.getByRole('link', { name: 'Millie Boyd' }).element().getBoundingClientRect();
		const chosen = page.getByRole('heading', { level: 2, name: 'Invoice 1042' }).element().getBoundingClientRect();

		expect(chosen.left).toBeGreaterThan(listEntry.right);
	});

	it('holds the list column between 20 and 24rem', async () => {
		await setup();

		const entry = page.getByRole('link', { name: 'Millie Boyd' }).element().getBoundingClientRect();
		const panel = page.getByRole('heading', { level: 2 }).element().closest('.panel')!.getBoundingClientRect();

		expect(panel.left).toBeGreaterThanOrEqual(320);
		expect(panel.left).toBeLessThanOrEqual(384 + entry.left);
	});

	it('draws no way back, since the list is already beside the panel', async () => {
		await setup();

		await expect.element(page.getByRole('link', { name: 'All invoices' })).not.toBeInTheDocument();
	});

	it('shows what to do in the panel when nothing is chosen', async () => {
		await setup({ hasSelection: false, withNothingChosen: true });

		await expect.element(page.getByText('Pick an Invoice.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();
	});

	it('leaves the panel empty when nothing is chosen and nothing is said', async () => {
		await setup({ hasSelection: false });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1042' })).not.toBeInTheDocument();
	});

	it('scrolls the list by itself', async () => {
		await setup({ viewport: [1440, 300] });
		const scroller = page.getByRole('link', { name: 'Millie Boyd' }).element().closest('.list')!;

		expect(getComputedStyle(scroller).overflowY).toBe('auto');
	});
});

describe('TwoLayer, narrow', () => {
	it('is the list alone when nothing is chosen', async () => {
		await setup({ viewport: NARROW, hasSelection: false, withNothingChosen: true });

		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();
		await expect.element(page.getByText('Pick an Invoice.')).not.toBeVisible();
	});

	it('opens the chosen entry as the page, under the same heading, with a way back to the list', async () => {
		await setup({ viewport: NARROW });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1042' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('link', { name: 'All invoices' })).toHaveAttribute('href', '/invoices');
	});

	it('folds its own heading away for an entry that heads itself, keeping it for assistive technology', async () => {
		await setup({ viewport: NARROW, isTitleFoldedWhenChosen: true });

		const title = page.getByRole('heading', { level: 1, name: 'Invoices' });
		await expect.element(title).toBeInTheDocument();
		expect(isDrawn(title.element())).toBe(false);
		await expect.element(page.getByRole('link', { name: 'All invoices' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1042' })).toBeVisible();
	});

	it('keeps its heading drawn beside the list on a wide screen, folded or not', async () => {
		await setup({ isTitleFoldedWhenChosen: true });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
		expect(isDrawn(page.getByRole('heading', { level: 1 }).element())).toBe(true);
	});

	it('starts its heading where the wide page does', async () => {
		await setup({ viewport: NARROW });

		expect(page.getByRole('heading', { level: 1 }).element().getBoundingClientRect().left).toBeGreaterThan(0);
	});
});

describe('TwoLayer, with an empty list', () => {
	it.each([WIDE, NARROW])('is one panel at %s by %s', async (...viewport) => {
		await setup({ viewport, isEmpty: true, withNothingChosen: true });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'All invoices' })).not.toBeInTheDocument();
		await expect.element(page.getByText('Pick an Invoice.')).not.toBeInTheDocument();
		await expect.element(page.getByRole('heading', { level: 2 })).not.toBeInTheDocument();
	});

	it('holds what it says to a reading measure on a wide screen', async () => {
		await setup({ isEmpty: true });

		const box = page.getByRole('list').element().getBoundingClientRect();

		expect(box.width).toBeGreaterThan(384);
		expect(box.width).toBeLessThan(800);
	});

	it('keeps the list and its focus when the first item arrives, and when the last one goes', async () => {
		const screen = await setup({ isEmpty: true });
		const entry = page.getByRole('link', { name: 'Millie Boyd' });
		entry.element().focus();

		await screen.rerender({ isEmpty: false });
		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1042' })).toBeVisible();
		await expect.element(entry).toHaveFocus();

		await screen.rerender({ isEmpty: true });
		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1042' })).not.toBeInTheDocument();
		await expect.element(entry).toHaveFocus();
	});

	it('keeps both placeholders while the read is not done', async () => {
		await setup({ isEmpty: true, read: { status: 'loading', label: 'Loading invoices' } });

		const placeholder = page.getByRole('status', { name: 'Loading invoices' }).element().getBoundingClientRect();
		// The panel's placeholder has no role (case 2 of the query rule).
		expect(document.querySelector('.panel')!.getBoundingClientRect().left).toBeGreaterThan(placeholder.right - 1);
	});
});

describe('TwoLayer, while the read is not done', () => {
	it('keeps the heading and a placeholder while loading', async () => {
		await setup({ read: { status: 'loading', label: 'Loading invoices' } });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
		await expect.element(page.getByRole('status', { name: 'Loading invoices' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).not.toBeInTheDocument();
	});

	// The Overview's first visit (#3603): the shape of the page, the day under the title, and the panel beside the list.
	it('draws the list and the panel in their places, with what the head knows without the read', async () => {
		const dateLine = createRawSnippet(() => ({ render: () => '<p>Wednesday, December 16</p>' }));
		await setup({ read: { status: 'loading', label: 'Loading invoices' }, pendingIntro: dateLine });

		await expect.element(page.getByText('Wednesday, December 16')).toBeVisible();
		await expect.element(page.getByText('December 15 to January 18')).not.toBeInTheDocument();
		await expect.element(page.getByRole('link', { name: 'New invoice' })).not.toBeInTheDocument();
		const placeholder = page.getByRole('status', { name: 'Loading invoices' }).element().getBoundingClientRect();
		// The panel's placeholder has no role: only the list's status is announced (case 2 of the query rule).
		const panel = document.querySelector('.panel')!.getBoundingClientRect();
		expect(panel.left).toBeGreaterThan(placeholder.right - 1);
		expect(panel.height).toBeGreaterThan(0);
	});

	it('says what could not be loaded when the read failed', async () => {
		await setup({ read: { status: 'failed', message: "We couldn't load the invoices." } });

		await expect.element(page.getByRole('alert').first()).toHaveTextContent("We couldn't load the invoices.");
	});
});

// Stands in for the router: a press on a link never leaves the test page.
const stay = (event: Event) => event.preventDefault();

const entry = (name: string) => page.getByRole('link', { name });
const panelHeading = () => page.getByRole('heading', { level: 2, name: 'Invoice 1042' });

async function press(name: string) {
	(entry(name).element() as HTMLElement).focus();
	await userEvent.keyboard('{Enter}');
}

describe('TwoLayer, by keyboard', () => {
	beforeEach(() => document.addEventListener('click', stay));
	afterEach(() => document.removeEventListener('click', stay));

	it('moves focus to the heading of the entry already shown', async () => {
		await setup();

		await press('Persephone Adeyemi-Wollstonecraft');

		await expect.element(panelHeading()).toHaveFocus();
	});

	it('moves focus to the heading once another entry lands', async () => {
		await setup();

		await press('Millie Boyd');
		await expect.element(entry('Millie Boyd')).toHaveFocus();
		panelHeading().element().textContent = 'Invoice 1043';

		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1043' })).toHaveFocus();
	});

	it('follows a heading its page replaces', async () => {
		await setup();
		await press('Millie Boyd');
		const first = panelHeading().element();
		first.textContent = 'Invoice 1043';
		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1043' })).toHaveFocus();

		const second = document.createElement('h2');
		second.textContent = 'Invoice 1044';
		const parent = first.parentElement!;
		// Something else landing in the panel leaves the focused heading alone.
		parent.append(document.createElement('p'));
		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1043' })).toHaveFocus();
		first.remove();
		await expect.element(page.getByRole('heading', { level: 2 })).not.toBeInTheDocument();
		parent.append(second);

		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoice 1044' })).toHaveFocus();
	});

	it('takes nothing from a reader who has moved on', async () => {
		await setup();
		await press('Millie Boyd');
		const other = entry('Persephone Adeyemi-Wollstonecraft');
		(other.element() as HTMLElement).focus();

		panelHeading().element().textContent = 'Invoice 1043';

		await expect.element(other).toHaveFocus();
	});

	it('leaves focus on the entry for a press of the pointer', async () => {
		await setup();

		await entry('Persephone Adeyemi-Wollstonecraft').click();

		await expect.element(panelHeading()).not.toHaveFocus();
	});

	it('returns focus to the entry when the list comes back', async () => {
		const screen = await setup({ viewport: NARROW, hasSelection: false });
		await press('Millie Boyd');
		await screen.rerender({ hasSelection: true });
		(page.getByRole('link', { name: 'All invoices' }).element() as HTMLElement).focus();

		await screen.rerender({ hasSelection: false });

		await expect.element(entry('Millie Boyd')).toHaveFocus();
	});

	it('waits past what lands in the panel before the chosen heading', async () => {
		await setup();
		(page.getByRole('list').element() as HTMLElement).click();
		await press('Millie Boyd');

		panelHeading().element().parentElement!.append(document.createElement('p'));

		await expect.element(entry('Millie Boyd')).toHaveFocus();
	});

	it('leaves focus where it is when the list comes back and the reader is elsewhere', async () => {
		const screen = await setup();
		await press('Millie Boyd');
		const action = page.getByRole('link', { name: 'New invoice' });
		(action.element() as HTMLElement).focus();

		await screen.rerender({ hasSelection: false });

		await expect.element(action).toHaveFocus();
	});
});
