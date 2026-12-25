import { sectionId, sectionOfHash as resolve, type SectionPrefixes } from '#lib/recordSectionAddress.js';
import { SECTION_HEADINGS, WAITING_HEADINGS } from './sectionOrder.js';

export { sectionId } from '#lib/recordSectionAddress.js';

export const PANE_IDS: readonly string[] = SECTION_HEADINGS.map((heading) => sectionId(heading));
export const WAITING_IDS: readonly string[] = WAITING_HEADINGS.map((heading) => sectionId(heading));
const OWN_IDS: ReadonlySet<string> = new Set([...PANE_IDS, ...WAITING_IDS]);

const PREFIXES: SectionPrefixes = [
	['visit-', 'visits'],
	['add-visit', 'visits'],
	['invoice-', 'invoices'],
	['contract-', 'contract'],
	['void-request-', 'contract'],
	['payer-', 'payer'],
	['claim-', 'claims'],
	['birth-plan-', 'birth-plan'],
	['practice-questions', 'about'],
	['note', 'about']
];

/**
The id of the section of the Engagement record a `location.hash` names, or
undefined for a bare address or one the record does not draw (#3022). A
section's own id opens that section or nothing: the prefixes, which find the
section that holds a row, are never asked about it (#4547).
*/
export function sectionOfHash(hash: string, drawnIds: readonly string[]): string | undefined {
	return resolve(hash, drawnIds, OWN_IDS.has(hash.replace(/^#/, '')) ? [] : PREFIXES);
}
