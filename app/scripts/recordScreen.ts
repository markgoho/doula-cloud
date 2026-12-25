// A Client's page as the walk finds it (ADR-0089): tabs, or their rows where
// the page is narrow, and the pages under Summary.
import type { APIRequestContext, Page } from '@playwright/test';
import { send } from './seedThroughBff';

/**
Waits for Summary: the page's own address, with its parts drawn.
*/
export async function waitForSummary(page: Page, timeout = 20_000): Promise<void> {
	await page.locator('.rp [data-home]').filter({ visible: true }).first().waitFor({ state: 'visible', timeout });
}

/**
The ids of every part the page holds, the ones another tab hides included.
*/
export async function sectionIds(page: Page): Promise<string[]> {
	return page.locator('.rp section[id]').evaluateAll((sections) => sections.map((section) => section.id));
}

/**
A section's id from its heading, as the record makes it.
*/
export function sectionIdOf(heading: string): string {
	return heading.toLowerCase().replaceAll(/[^a-z\d]+/g, '-');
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
