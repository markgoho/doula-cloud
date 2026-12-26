/*
 * What the side menu's search finds (ADR-0089): a Client by name, and a part
 * of the Client's page when a word after the name says which ("millie visits").
 */
import { resolve } from '$app/paths';
import { loadClients, type ClientListItem } from '#lib/client.js';
import { careLine, primaryLine } from '#lib/clientCard.js';
import { TAB_HEADINGS, type TabHeading } from '#lib/clientPageTabs.js';
import type { Fetcher } from '#lib/fetcher.js';
import { sectionId } from '#lib/recordSectionAddress.js';
import { signalState } from '#lib/signalState.svelte.js';

export interface Found {
	key: string;
	name: string;
	/**
	The part of the page the row opens, or where the Client's care stands.
	*/
	line: string;
	href: string;
}

export interface FoundClients {
	items: Found[];
	hasMore: boolean;
}

const ROWS_SHOWN = 8;
const MIN_PART_LETTERS = 3;

/**
The Client's name the words hold once a trailing part of the page is taken off, and those parts. No name is left where the words are a part alone.
*/
export function partAsked(words: string): { name: string; parts: TabHeading[] } | undefined {
	const typed = words.trim().split(/\s+/);
	for (const taken of [2, 1]) {
		const part = typed.slice(-taken).join(' ').toLocaleLowerCase('en-US');
		if (typed.length <= taken || part.length < MIN_PART_LETTERS) continue;
		const parts = TAB_HEADINGS.filter((heading) => heading.toLocaleLowerCase('en-US').startsWith(part));
		if (parts.length > 0) return { name: typed.slice(0, -taken).join(' '), parts };
	}
	return undefined;
}

/**
A Client's page: at the care it opens on, or the Client's own address, which goes on to care that has ended.
*/
export function clientPageHref(practiceId: string, client: Pick<ClientListItem, 'clientId' | 'openEngagements'>): string {
	const care = primaryLine(client.openEngagements ?? []);
	return care
		? resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId: care.engagementId })
		: resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: client.clientId });
}

const hasPage = (client: ClientListItem) => (client.openEngagements ?? []).length > 0 || client.careGroup === 'past';

const isNamed = (client: Pick<ClientListItem, 'name'>, name: string) => {
	const own = client.name.toLocaleLowerCase('en-US');
	return name.toLocaleLowerCase('en-US').split(' ').every((word) => own.includes(word));
};

/**
The given name the search matched where a Client goes by another: "Camille" finds "Millie Boyd" (#4903).
*/
const givenNameWords = ({ name, givenName }: ClientListItem, words: string) =>
	givenName && !isNamed({ name }, words) && isNamed({ name: givenName }, words.trim().split(/\s+/, 1)[0]!) ? `Given name ${givenName}` : undefined;

async function named(fetcher: Fetcher, practiceId: string, name: string): Promise<{ items: ClientListItem[]; hasMore: boolean }> {
	try {
		return await loadClients(fetcher, practiceId, { name, showAll: true });
	} catch (error) {
		if (!signalState.isLost) throw error;
		// With no signal the device answers with the Clients it holds, whole (#1931).
		const { items } = await loadClients(fetcher, practiceId);
		return { items: items.filter((client) => isNamed(client, name)), hasMore: false };
	}
}

export async function findClients(fetcher: Fetcher, practiceId: string, words: string, zone: string): Promise<FoundClients> {
	const asked = partAsked(words);
	const [whole, rest] = await Promise.all([named(fetcher, practiceId, words), asked && named(fetcher, practiceId, asked.name)]);

	const clientRow = (client: ClientListItem): Found => ({
		key: client.clientId,
		name: client.name,
		line: [givenNameWords(client, words), careLine(client, zone) ?? (client.careGroup === 'past' ? 'Past' : 'No care yet')].filter(Boolean).join(', '),
		href: clientPageHref(practiceId, client)
	});
	const partRows = (client: ClientListItem, parts: readonly TabHeading[]): Found[] =>
		hasPage(client)
			? parts.map((part) => ({
					key: `${client.clientId} ${part}`,
					name: client.name,
					line: part,
					href: `${clientPageHref(practiceId, client)}#${sectionId(part)}`
				}))
			: [];

	// One Client alone: every part of the page is one press away.
	const isOne = whole.items.length === 1 && !whole.hasMore;
	const items = [
		...whole.items.flatMap((client) => [clientRow(client), ...(isOne ? partRows(client, TAB_HEADINGS) : [])]),
		...(asked && rest ? rest.items.flatMap((client) => partRows(client, asked.parts)) : [])
	];
	return { items: items.slice(0, ROWS_SHOWN), hasMore: whole.hasMore || rest?.hasMore === true || items.length > ROWS_SHOWN };
}
