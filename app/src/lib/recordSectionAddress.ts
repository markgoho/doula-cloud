/*
 * Which section of a record an address opens (#3022). Every link into a
 * record already ends in a hash: a section's own id, or the id of a row inside
 * one. The row is never looked up in the page, because rows load late and sit
 * behind caps; the hash's prefix says which section holds it.
 */

export type SectionPrefixes = readonly (readonly [prefix: string, section: string])[];

/**
The id RecordDetail gives a section: its heading, lowercased, in dashes.
*/
export function sectionId(heading: string): string {
	return heading
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
}

/**
The id of the section a `location.hash` names, or undefined for a bare address
or one that names nothing the record draws. `sectionIds` are the sections this
record has, so a section a reader does not have is a bare address; `prefixes`
maps the start of a row's id to the section that holds it.
*/
export function sectionOfHash(hash: string, sectionIds: readonly string[], prefixes: SectionPrefixes): string | undefined {
	const id = hash.startsWith('#') ? hash.slice(1) : hash;
	if (!id) return undefined;
	const section = sectionIds.find((candidate) => candidate === id) ?? prefixes.find(([prefix]) => id.startsWith(prefix))?.[1];
	return section !== undefined && sectionIds.includes(section) ? section : undefined;
}
