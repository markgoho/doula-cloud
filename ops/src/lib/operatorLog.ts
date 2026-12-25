import { answer, type Outcome } from './act.ts';
import type { ContactList, LegalDocumentKey, LogPage, LogRow, LogSubject, StepUpRefusalReason, SubjectKind } from './bff.generated.ts';
import { cursorQuery, routeRequest } from './bffRoute.ts';
import { CHANGE_LABELS } from './clearinghouseNotices.ts';
import { credits } from './foundingGrant.ts';
import { longDate, newYorkDay } from './dates.ts';
import { money } from './money.ts';
import { monthName } from './monthlyCredits.ts';
import { MARK_LABELS } from './questions.ts';
import { outboxLabel } from './system.ts';

export type { LogPage, LogRow, LogSubject } from './bff.generated.ts';

export const ACTION_LABELS: Record<LogRow['action'], string> = {
	sign_in: 'Signed in',
	sign_out: 'Signed out',
	step_up_refused: 'Passkey or code refused',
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
	cost_line_recorded: 'Entered a cost line',
	clearinghouse_notice_sent: 'Sent a notice to Stedi',
	flag_everyone_changed: 'Changed a Flag for everyone',
	flag_practice_changed: 'Changed a Flag for a Practice',
	flag_segment_changed: 'Changed a Flag for a Segment',
	segment_created: 'Created a Segment',
	segment_renamed: 'Renamed a Segment',
	segment_practice_changed: 'Changed who is in a Segment',
	segment_deleted: 'Deleted a Segment',
	connector_key_made: 'Made a Claude connector key',
	connector_key_turned_off: 'Turned off a Claude connector key',
	question_marked: 'Marked a question',
	question_unmarked: 'Removed a mark from a question',
	question_deleted: 'Deleted a question',
	outbox_row_requeued: 'Queued a failed row to send again',
	passkey_added: 'Added a passkey',
	passkey_removed: 'Removed a passkey'
};

const LEGAL_DOCUMENTS: Record<LegalDocumentKey, string> = { terms: 'The Terms of Service', privacy: 'The Privacy Policy' };

const REFUSAL_REASONS: Record<StepUpRefusalReason, string> = {
	no_sign_in: 'No sign-in came with the code',
	not_verified: 'The sign-in could not be verified',
	other_operator: "The sign-in was another operator's",
	no_authenticator_code: 'The sign-in had no authenticator-app code',
	stale_sign_in: 'The sign-in was more than 5 minutes old',
	passkey_not_verified: 'The passkey could not be verified'
};

const CONTACT_LISTS: Record<ContactList, string> = { practices: 'The Practices list', deleted: 'The Deleted Practices list' };

const SUBJECT_LABELS: Record<SubjectKind, string> = { practice: 'Practice', staff: 'Staff member', feedback: 'Feedback', question: 'Question' };

// What doula-ops calls a passkey when it cannot tell where it is kept.
const UNNAMED_PASSKEY = 'Passkey';

function count(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

function refundDetail(row: Extract<LogRow, { action: 'refund' }>): string {
	const d = row.details;
	const owner = d.requestedBy?.name ?? `a Staff member no longer on file (${d.requestedByStaffId})`;
	return `${credits(d.credits)}, ${money(d.amountCents)} back, ${money(d.taxCents)} of it tax. Asked for by ${owner} on ${longDate(d.requestedOn)}`;
}

export function logDetail(row: LogRow): string | undefined {
	switch (row.action) {
		case 'step_up_refused': {
			return REFUSAL_REASONS[row.details.reason];
		}
		case 'refund': {
			return refundDetail(row);
		}
		case 'founding_grant': {
			return `${credits(row.details.credits)} for ${row.details.staffCount} Staff`;
		}
		case 'legal_version_published': {
			const d = row.details;
			const takes = d.document === 'terms' ? 'take' : 'takes';
			return `${LEGAL_DOCUMENTS[d.document]} that ${takes} effect ${longDate(d.version)}, ${d.material ? 'material' : 'not material'}`;
		}
		case 'signup_address_added': {
			const d = row.details;
			return d.forTesting ? `${d.address}, for a test Practice` : d.address;
		}
		case 'owner_contact_read': {
			const d = row.details;
			return `${CONTACT_LISTS[d.list]}, ${count(d.practiceIds.length, 'Practice', 'Practices')}`;
		}
		case 'practice_deletion_requested': {
			return `Deletes on ${newYorkDay(row.details.finalizeAt)} unless an Owner restores it`;
		}
		case 'cost_line_recorded': {
			const d = row.details;
			return `${d.vendor}, ${d.kind === 'overhead' ? 'Overhead' : 'Platform'}, ${money(d.amountCents)} for ${monthName(d.month)}`;
		}
		case 'clearinghouse_notice_sent': {
			return CHANGE_LABELS[row.details.change];
		}
		case 'staff_lookup': {
			const d = row.details;
			return `${d.email}, ${count(d.staffIds.length, 'Staff member', 'Staff members')}`;
		}
		case 'flag_everyone_changed': {
			const d = row.details;
			return `${d.flag}, ${d.on ? 'from off to on' : 'from on to off'} for everyone`;
		}
		case 'flag_practice_changed': {
			const d = row.details;
			return `${d.flag}, Practice ${d.on ? 'added' : 'removed'}`;
		}
		case 'flag_segment_changed': {
			const d = row.details;
			return `${d.flag}, ${d.segmentName} ${d.on ? 'added' : 'removed'}`;
		}
		case 'sign_in': {
			const kept = row.details.passkey;
			if (kept === undefined) return undefined;
			return kept === UNNAMED_PASSKEY ? 'With a passkey' : `With a passkey from ${kept}`;
		}
		case 'passkey_added':
		case 'passkey_removed':
		case 'segment_created': {
			return row.details.name;
		}
		case 'segment_renamed': {
			return `From ${row.details.before} to ${row.details.name}`;
		}
		case 'segment_practice_changed': {
			const d = row.details;
			return `${d.segmentName}, Practice ${d.in ? 'added' : 'removed'}`;
		}
		case 'segment_deleted': {
			const d = row.details;
			return `${d.name}, ${count(d.practiceIds.length, 'Practice', 'Practices')} in it`;
		}
		case 'connector_key_made': {
			return `Stops working on ${newYorkDay(row.details.expiresAt)}`;
		}
		case 'question_marked':
		case 'question_unmarked': {
			return MARK_LABELS[row.details.mark];
		}
		case 'outbox_row_requeued': {
			return outboxLabel(row.details.outbox);
		}
		case 'question_deleted':
		case 'connector_key_turned_off':
		case 'sign_out':
		case 'second_factor_cleared':
		case 'feedback_read':
		case 'signup_gate_opened':
		case 'practice_marked_for_testing':
		case 'practice_unmarked_for_testing': {
			return undefined;
		}
	}
}

export function subjectFact(subject: LogSubject): { label: string; value: string } {
	const label = SUBJECT_LABELS[subject.kind];
	if (subject.name === undefined) return { label, value: `No longer on file (${subject.id})` };
	return { label, value: subject.deleted ? `${subject.name} (deleted)` : subject.name };
}

export async function readOperatorLog(cursor: string | undefined, fetcher: typeof fetch = fetch): Promise<Outcome<LogPage>> {
	const route = 'GET /api/operator-log';
	const [path, init] = routeRequest(route);
	return answer(route, await fetcher(path + cursorQuery(cursor), init));
}
