/*
 * Which section of the Engagement record an address opens (#3022). Every
 * link into the record already ends in a hash: a section's own id, or the id
 * of a row inside one. The row is never looked up in the page, because rows
 * load late and sit behind caps; the hash's prefix says which section holds it.
 */

/**
The id RecordDetail gives a section: its heading, lowercased, in dashes.
*/
export function sectionId(heading: string): string {
	return heading
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
}

const PREFIXES: readonly (readonly [prefix: string, section: string])[] = [
	['visit-', 'visits'],
	['add-visit', 'visits'],
	['invoice-', 'invoices'],
	['contract-', 'contract'],
	['void-request-', 'contract']
];

/**
The id of the section a `location.hash` names, or undefined for a bare address
or one that names nothing the record draws. `sectionIds` are the sections this
record has, so a section a reader does not have is a bare address.
*/
export function sectionOfHash(hash: string, sectionIds: readonly string[]): string | undefined {
	const id = hash.startsWith('#') ? hash.slice(1) : hash;
	if (!id) return undefined;
	const section = sectionIds.find((candidate) => candidate === id) ?? PREFIXES.find(([prefix]) => id.startsWith(prefix))?.[1];
	return section !== undefined && sectionIds.includes(section) ? section : undefined;
}
