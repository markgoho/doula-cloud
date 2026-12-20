import { refusal, type Outcome } from './act.ts';
import { credits } from './foundingGrant.ts';
import { longDate, newYorkDay } from './dates.ts';
import { money } from './money.ts';
import { monthName } from './monthlyCredits.ts';
import { readJson } from './readJson.js';

export type LogSubject = { kind: 'practice' | 'staff' | 'feedback'; id: string; name: string | null; deleted: boolean };

export type LogRow = {
	id: string;
	at: string;
	operator: string;
	action: string;
	subject: LogSubject | null;
	details: Record<string, unknown>;
	requestedBy?: { id: string; name: string | null };
};

export type LogPage = { items: LogRow[]; nextCursor?: string; hasMore: boolean };

// A new action in operator_acts' CHECK needs its words here.
export const ACTION_LABELS: Record<string, string> = {
	sign_in: 'Signed in',
	sign_out: 'Signed out',
	step_up_refused: 'Authenticator code refused',
	refund: 'Refund',
	founding_grant: 'Founding grant',
	second_factor_cleared: 'Two-step sign-in reset',
	owner_contact_read: 'Read Owners’ contacts',
	feedback_read: 'Read a piece of Feedback',
	signup_address_added: 'Added to the signup allowlist',
	signup_gate_opened: 'Opened the signup gate',
	legal_version_published: 'Published a legal version',
	staff_lookup: 'Looked up a Staff member',
	practice_marked_for_testing: 'Marked a Practice for testing',
	practice_unmarked_for_testing: 'Unmarked a Practice for testing',
	practice_deletion_requested: 'Started a Practice’s deletion',
	cost_line_recorded: 'Entered a cost line'
};

const LEGAL_DOCUMENTS: Record<string, string> = { terms: 'The Terms of Service', privacy: 'The Privacy Policy' };

const REFUSAL_REASONS: Record<string, string> = {
	no_sign_in: 'No sign-in came with the code',
	not_verified: 'The sign-in could not be verified',
	other_operator: "The sign-in was another operator's",
	no_authenticator_code: 'The sign-in had no authenticator-app code',
	stale_sign_in: 'The sign-in was more than 5 minutes old'
};

const CONTACT_LISTS: Record<string, string> = { practices: 'The Practices list', deleted: 'The Deleted Practices list' };

function count(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

function refundDetail(row: LogRow): string {
	const d = row.details as { requestedByStaffId: string; requestedOn: string; credits: number; amountCents: number; taxCents: number };
	const owner = row.requestedBy?.name ?? `a Staff member no longer on file (${d.requestedByStaffId})`;
	return `${credits(d.credits)}, ${money(d.amountCents)} back, ${money(d.taxCents)} of it tax. Asked for by ${owner} on ${longDate(d.requestedOn)}`;
}

export function logDetail(row: LogRow): string | undefined {
	switch (row.action) {
		case 'step_up_refused': {
			const reason = String(row.details.reason);
			return REFUSAL_REASONS[reason] ?? reason;
		}
		case 'refund': {
			return refundDetail(row);
		}
		case 'founding_grant': {
			const d = row.details as { staffCount: number; credits: number };
			return `${credits(d.credits)} for ${d.staffCount} Staff`;
		}
		case 'legal_version_published': {
			const d = row.details as { document: string; version: string; material: boolean };
			const takes = d.document === 'terms' ? 'take' : 'takes';
			return `${LEGAL_DOCUMENTS[d.document]} that ${takes} effect ${longDate(d.version)}, ${d.material ? 'material' : 'not material'}`;
		}
		case 'signup_address_added': {
			return row.details.forTesting === true ? `${String(row.details.address)}, for a test Practice` : String(row.details.address);
		}
		case 'owner_contact_read': {
			const d = row.details as { list: string; practiceIds: string[] };
			return `${CONTACT_LISTS[d.list] ?? d.list}, ${count(d.practiceIds.length, 'Practice', 'Practices')}`;
		}
		case 'practice_deletion_requested': {
			return `Deletes on ${newYorkDay(String(row.details.finalizeAt))} unless an Owner restores it`;
		}
		case 'cost_line_recorded': {
			const d = row.details as { vendor: string; kind: string; month: string; amountCents: number };
			return `${d.vendor}, ${d.kind === 'overhead' ? 'Overhead' : 'Platform'}, ${money(d.amountCents)} for ${monthName(d.month)}`;
		}
		case 'staff_lookup': {
			const d = row.details as { email: string; staffIds: string[] };
			return `${d.email}, ${count(d.staffIds.length, 'Staff member', 'Staff members')}`;
		}
	}
	return undefined;
}

export function subjectFact(subject: LogSubject): { label: string; value: string } {
	const label = subject.kind === 'practice' ? 'Practice' : 'Staff member';
	if (subject.name === null) return { label, value: `No longer on file (${subject.id})` };
	return { label, value: subject.deleted ? `${subject.name} (deleted)` : subject.name };
}

export async function readOperatorLog(cursor: string | undefined, fetcher: typeof fetch = fetch): Promise<Outcome<LogPage>> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher('/api/operator-log' + query, { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}
