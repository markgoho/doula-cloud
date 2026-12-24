/* eslint-disable unicorn/no-null -- the readings these feed record an absent element as null */
/* eslint-disable unicorn-js/consistent-function-scoping -- a helper used inside addInitScript must stay inside its callback, which runs in the browser */
// The Engagement record as the walk and the climb-evidence scripts find it:
// three panels (a group each, or a navigation once one of its sections is
// open), whose rows link to the record's sections. One place to change when
// the record's layout does.
import type { APIRequestContext, BrowserContext, Locator, Page } from '@playwright/test';
import { send } from './seedThroughBff';

const PANEL_NAMES = ['Care', 'Billing', 'Doulas'];

interface RecordOnScreen {
	/**
	The panels drawn, or the one navigation that stands in for them while a section is open.
	*/
	panels: () => HTMLElement[];
	/**
	What holds the panels, the bars that hold their place included; null when nothing of it is drawn.
	*/
	panelsBlock: () => Element | null;
	/**
	Every link from a panel to a section, the ones inside a folded panel included.
	*/
	lines: () => HTMLAnchorElement[];
	/**
	The section the address names, or null on the record's own address.
	*/
	openSection: () => HTMLElement | null;
	/**
	The block above the panels that holds the Client's name.
	*/
	header: () => Element | null;
	/**
	The line drawn under the Client's name.
	*/
	statusLine: () => HTMLElement | null;
}

declare global {
	var recordOnScreen: RecordOnScreen;
}

/**
Gives every page of `context` the `recordOnScreen` readers, for code that runs inside `page.evaluate`.
*/
export async function installRecordReaders(context: BrowserContext): Promise<void> {
	await context.addInitScript((names) => {
		const nameOf = (element: Element) => {
			const labeledBy = element.getAttribute('aria-labelledby'); // spelling:ignore: aria-labelledby is an ARIA attribute name
			return (labeledBy ? document.querySelector(`#${CSS.escape(labeledBy)}`)?.textContent : element.getAttribute('aria-label'))?.trim() ?? '';
		};
		const heightOf = (element: Element) => element.getBoundingClientRect().height;
		const panels = () => [...document.querySelectorAll<HTMLElement>('main details, main nav')].filter((element) => names.includes(nameOf(element)));
		const panelsBlock = () => {
			const first = panels().at(0);
			const block = first?.tagName === 'DETAILS' ? first.parentElement : (first ?? document.querySelector('main [data-count][aria-hidden="true"]'));
			return block && heightOf(block) > 0 ? block : null;
		};
		const headerAround = (heading: Element | null, below: Element | undefined) => {
			if (!heading || !below) return heading;
			let block = heading;
			while (block.parentElement && !block.parentElement.contains(below)) block = block.parentElement;
			return block;
		};
		// eslint-disable-next-line unicorn-js/no-global-object-property-assignment -- a page global is how page.evaluate reaches these readers
		globalThis.recordOnScreen = {
			panels,
			panelsBlock,
			lines: () => panels().flatMap((panel) => [...panel.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]),
			openSection: () => {
				const named = location.hash.length > 1 ? document.querySelector(`#${CSS.escape(location.hash.slice(1))}`) : null;
				const section = named?.closest<HTMLElement>('main section[id]') ?? null;
				return section && heightOf(section) > 0 ? section : null;
			},
			header: () => headerAround(document.querySelector('main h1'), panels().at(0)),
			statusLine: () => (document.querySelector('main h1')?.nextElementSibling ?? null) as HTMLElement | null
		};
	}, PANEL_NAMES);
}

const main = (page: Page) => page.getByRole('main');
const panelNamed = (page: Page, name: string) => main(page).getByRole('group', { name, exact: true });

/**
Waits for the record's own page: its panels with their rows, folded or not, and no section open over them.
*/
export async function waitForPanels(page: Page, timeout = 20_000): Promise<void> {
	const care = panelNamed(page, 'Care');
	await care.waitFor({ state: 'visible', timeout });
	await care.getByRole('link', { includeHidden: true }).first().waitFor({ state: 'attached', timeout });
}

/**
Waits for the record to load, on its own page or with a section open.
*/
export async function waitForRecord(page: Page, timeout = 20_000): Promise<void> {
	await main(page).getByRole('region').first().waitFor({ state: 'visible', timeout });
}

/**
The ids of the sections the panels link to, in the order drawn.
*/
export async function lineIds(page: Page): Promise<string[]> {
	return page.evaluate(() => [...new Set(globalThis.recordOnScreen.lines().map((link) => link.hash.slice(1)))]);
}

async function isSectionOpen(page: Page): Promise<boolean> {
	return page.evaluate(() => globalThis.recordOnScreen.panels().every((panel) => panel.tagName !== 'DETAILS'));
}

/**
The ids of every section of the record: the panels' own, then the ones on the record's page that no row links to. While
a section is open the rest are hidden, so all of them count, the ones this record leaves out included.
*/
export async function sectionIds(page: Page): Promise<string[]> {
	const all = main(page).locator('section[id]');
	const drawn = (await isSectionOpen(page)) ? all : all.filter({ visible: true });
	const drawnIds = await drawn.evaluateAll((sections) => sections.map((section) => section.id));
	return [...new Set([...(await lineIds(page)), ...drawnIds])];
}

/**
A section's id from its heading, as the record makes it.
*/
export function sectionIdOf(heading: string): string {
	return heading.toLowerCase().replaceAll(/[^a-z\d]+/g, '-');
}

async function linkTo(page: Page, id: string): Promise<{ link: Locator; panel?: string } | undefined> {
	const toSection = page.locator(`[href="#${id}"]`);
	for (const name of PANEL_NAMES) {
		const sibling = main(page).getByRole('navigation', { name, exact: true }).getByRole('link').and(toSection);
		if ((await sibling.count()) > 0) return { link: sibling.first() };
		const row = panelNamed(page, name).getByRole('link', { includeHidden: true }).and(toSection);
		if ((await row.count()) > 0) return { link: row.first(), panel: name };
	}
	const elsewhere = main(page).getByRole('link').and(toSection);
	return (await elsewhere.count()) > 0 ? { link: elsewhere.first() } : undefined;
}

/**
Opens a section the way a person does and returns how many presses it took: back to the panels when another section is
open over them, the panel when it is folded, then the row. A section no link on the page leads to is on the record's own
page, so its address is followed and nothing is pressed. Visit requests has no address (`#visit-requests` opens Visits),
so it is scrolled to.
*/
export async function openSection(page: Page, id: string, timeout = 8000): Promise<number> {
	const wasSectionOpen = await isSectionOpen(page);
	let presses = 0;
	let found = await linkTo(page, id);
	if (wasSectionOpen && !found) {
		const name = await main(page).getByRole('heading', { level: 1 }).textContent();
		await main(page).getByRole('link', { name: (name ?? '').trim(), exact: true }).click({ timeout });
		await waitForPanels(page, timeout);
		presses++;
		found = await linkTo(page, id);
	}
	if (found) {
		if (found.panel !== undefined && !(await found.link.isVisible())) {
			await panelNamed(page, found.panel).locator('summary').click({ timeout });
			presses++;
		}
		await found.link.click({ timeout });
		presses++;
	} else if (id !== 'visit-requests') {
		await page.evaluate((hash) => {
			location.hash = hash;
		}, id);
	}
	const section = main(page).locator(`section#${id}`);
	await section.waitFor({ state: 'visible', timeout });
	if (id === 'visit-requests') await section.scrollIntoViewIfNeeded({ timeout });
	return presses;
}

/**
Every Client a reader's list holds, by the name it shows: the Clients in care, then the past ones and the ones with no work yet.
*/
export async function clientIdsByName(request: APIRequestContext, practiceId: string, headers: Record<string, string>): Promise<Map<string, string>> {
	const clients = new Map<string, string>();
	for (const care of ['', 'past', 'nowork']) {
		let cursor = '';
		do {
			const page = await send(request, 'POST /api/practices/{practiceId}/clients/list', { practiceId }, headers, { care, cursor });
			for (const item of page.items) if (!clients.has(item.name)) clients.set(item.name, item.clientId);
			cursor = page.nextCursor ?? '';
		} while (cursor);
	}
	return clients;
}
