/**
 * Who read a Client's private details, and when (#3995): the Owner's read of
 * the record the BFF keeps, and the words for each part of it.
 */
import type { Fetcher } from './fetcher.js';
import type { ClientSealedRead, ClientSealedReadsPage, SealedreadField, SealedreadSource } from './bff.generated.js';
import type { IconName } from './components/atoms/Icon/manifest.js';
import { apiErrorMessage } from './apiErrorMessage.js';
import { readRoute, routePath } from './bffRoute.js';

export type SealedRead = ClientSealedRead;
export type SealedReadsPage = ClientSealedReadsPage;

const SEALED_READS = 'GET /api/practices/{practiceId}/clients/{clientId}/sealed-reads' as const;

const FIELD_WORDS: Record<SealedreadField, string> = {
	member_id: 'Member ID',
	note: 'Notes',
	claim_file: 'Claim files from the payer',
	name: 'Name',
	date_of_birth: 'Date of birth',
	sex: 'Sex',
	address: 'Address',
	payer: 'Payer',
	payer_dates: 'Payer dates',
	payer_spelling: "Payer's spelling of the name",
	coverage_outcome: 'Coverage answer',
	paper_claim: 'Paper Claim'
};

const SOURCES: Record<SealedreadSource, { words: string; icon: IconName }> = {
	notes: { words: 'Notes', icon: 'notebook' },
	payer: { words: 'Payer', icon: 'identification-card' },
	eligibility_check: { words: 'Coverage check', icon: 'check-circle' },
	claim_to_payer: { words: 'Claim to the payer', icon: 'paper-plane-tilt' },
	held_records: { words: 'Held records', icon: 'file-text' },
	activity: { words: 'Activity, first time that day', icon: 'clock-counter-clockwise' },
	archive: { words: 'Practice archive', icon: 'tray' }
};

const ALL_FIELDS = Object.keys(FIELD_WORDS) as SealedreadField[];

export const FIELD_CHOICES = [
	{ value: '', label: 'All details' },
	...ALL_FIELDS.map((field) => ({ value: field, label: FIELD_WORDS[field] }))
];

export function sourceIcon(read: SealedRead): IconName {
	return SOURCES[read.source].icon;
}

/**
Where the details were read, then which ones: "Payer: member ID, sex".
*/
export function readWords(read: SealedRead): string {
	const source = SOURCES[read.source].words;
	const fields = ALL_FIELDS.filter((field) => read.fields.includes(field)).map((field) => FIELD_WORDS[field]);
	if (fields.length === 1 && fields[0] === source) return source;
	const [first, ...rest] = fields.map((words) => (words === 'Paper Claim' ? 'paper Claim' : words.charAt(0).toLowerCase() + words.slice(1)));
	return `${source}: ${[first, ...rest].join(', ')}`;
}

export async function loadSealedReads(
	fetcher: Fetcher,
	{ practiceId, clientId, field, cursor }: { practiceId: string; clientId: string; field: string; cursor: string }
): Promise<SealedReadsPage> {
	const query = new URLSearchParams();
	if (field) query.set('field', field);
	if (cursor) query.set('cursor', cursor);
	const response = await fetcher(routePath(SEALED_READS, { practiceId, clientId }, query));
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return readRoute(SEALED_READS, response);
}
