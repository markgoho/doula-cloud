import { sectionOfHash as resolve, type SectionPrefixes } from '#lib/recordSectionAddress.js';

export const SECTION_IDS = ['care', 'details', 'practice-questions', 'notes', 'activity', 'erase-data'] as const;

const PREFIXES: SectionPrefixes = [
	['who-', 'details'],
	['how-to-reach-', 'details'],
	['where-', 'details'],
	['what-else-', 'practice-questions'],
	['work', 'care'],
	['history', 'activity']
];

/**
The id of the section of the Client record a `location.hash` names, or undefined
for a bare address. An address from before the sections were renamed still opens
the section that holds what it named.
*/
export function sectionOfHash(hash: string, sectionIds: readonly string[]): string | undefined {
	return resolve(hash, sectionIds, PREFIXES);
}
