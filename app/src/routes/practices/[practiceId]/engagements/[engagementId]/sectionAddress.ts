import { sectionOfHash as resolve, type SectionPrefixes } from '#lib/recordSectionAddress.js';

export { sectionId } from '#lib/recordSectionAddress.js';

const PREFIXES: SectionPrefixes = [
	['visit-', 'visits'],
	['add-visit', 'visits'],
	['invoice-', 'invoices'],
	['contract-', 'contract'],
	['void-request-', 'contract'],
	['payer-', 'payer'],
	['claim-', 'claims'],
	['birth-plan-', 'birth-plan'],
	['details', 'kind-of-care']
];

/**
The id of the section of the Engagement record a `location.hash` names, or
undefined for a bare address or one the record does not draw (#3022).
*/
export function sectionOfHash(hash: string, sectionIds: readonly string[]): string | undefined {
	return resolve(hash, sectionIds, PREFIXES);
}
