import type {
	EngagementAttachedDoula,
	EngagementDetail,
	Message,
	MessageListResponse,
	OncallEngagementOnCall,
	Visit
} from '#lib/bff.generated.js';
import { resolvedFieldValueText, type ResolvedField } from '#lib/clientDetail.js';
import { formatGapTimes } from '#lib/coverageGap.js';
import { formatCalendarDayNear, formatPlannedVisit, formatPostpartum } from '#lib/dates.js';
import { onCallDayOf, type OnCallClock } from '#lib/onCallClock.js';
import { coveringWords, personWords, tonightLine } from '#lib/onCall.js';
import { someBornAlive } from '#lib/engagementDetail.js';
import { listWords } from '#lib/onCallDays.js';
import { dueLine } from '#lib/overview.js';
import { answerWords, type Field, type Instance } from '#lib/planInstance.js';

type Pregnancy = Pick<EngagementDetail, 'dueDate' | 'birthOutcome' | 'pregnancyEndedOn' | 'babies' | 'babiesBornAlive'>;

/**
The due date, or the time since a live birth and whether every baby was born alive. A pregnancy that ended any other way has neither.
*/
export function pregnancyLine(engagement: Pregnancy, timeZone: string, now: Date): string | undefined {
	const { dueDate, birthOutcome, pregnancyEndedOn } = engagement;
	if (!birthOutcome) return dueLine(dueDate, timeZone, now);
	if (!pregnancyEndedOn) return undefined;
	const day = formatCalendarDayNear(pregnancyEndedOn, timeZone, now);
	if (birthOutcome === 'live_birth') {
		return [`Born ${day}`, formatPostpartum(pregnancyEndedOn, timeZone, now), someBornAlive(engagement)].filter(Boolean).join(', ');
	}
	return birthOutcome === 'loss' ? `Pregnancy ended ${day}` : undefined;
}

export const NEW_MESSAGES_SHOWN = 3;

/**
The Client's Messages after the last Staff reply, and how many. A run that fills the page read has more behind it.
*/
export function newMessages(page: Pick<MessageListResponse, 'items' | 'hasMore'>): { shown: Message[]; words: string } | undefined {
	const run = page.items.slice(page.items.findLastIndex((message) => message.senderType === 'staff') + 1);
	if (run.length === 0) return undefined;
	const isLonger = page.hasMore && run.length === page.items.length;
	return {
		shown: run.slice(-NEW_MESSAGES_SHOWN),
		words: `${run.length}${isLonger ? '+' : ''} new ${!isLonger && run.length === 1 ? 'message' : 'messages'}`
	};
}

/**
What a plan says: each answered question, under its section's heading. A question or a section with no answer is left out.
*/
export function answeredFields({ fields, answers }: Pick<Instance, 'fields' | 'answers'>): Field[] {
	const said = fields.filter((field) => field.type === 'section_header' || answerWords(field, answers) !== undefined);
	return said.filter((field, index) => field.type !== 'section_header' || (said[index + 1]?.type ?? 'section_header') !== 'section_header');
}

/**
The Practice's own questions that have an answer, in the order it asks them. Its headings are left out, since a question reads on its own.
*/
export function answeredQuestions(fields: ResolvedField[]): OnRow[] {
	return fields
		.filter((field) => field.type !== 'section_header')
		.map((field) => ({ label: field.label, value: resolvedFieldValueText(field) }))
		.filter(({ value }) => value !== '');
}

interface OnRow {
	label: string;
	value: string;
}

interface WhoIsOn {
	title: string;
	line?: string;
	rows: OnRow[];
}

/**
Who holds the birth tonight, each Doula's on-call days, then each time one is away. Work with no on-call days names the attached Doulas and the next Visit, since the on-call read names nobody there. Undefined with nobody to name.
*/
export function whoIsOn(
	onCall: OncallEngagementOnCall,
	attached: readonly Pick<EngagementAttachedDoula, 'staffId' | 'name'>[],
	next: Visit | undefined,
	readerId: string | undefined,
	clock: OnCallClock,
	now: Date
): WhoIsOn | undefined {
	const { timeZone } = clock;
	const nameOf = ({ staffId, name }: Pick<EngagementAttachedDoula, 'staffId' | 'name'>) => personWords(staffId, name, readerId, true);
	if (!onCall.window) {
		if (!next && attached.length === 0) return undefined;
		return {
			title: attached.length === 1 ? 'Doula' : 'Doulas',
			line: attached.map((doula) => nameOf(doula)).join(', ') || 'No Doula',
			rows: next
				? [{ label: 'Next Visit', value: `${formatPlannedVisit(next, timeZone, now)}, ${personWords(next.staffId, next.staffName, readerId)}` }]
				: []
		};
	}
	const today = onCallDayOf(now, clock);
	const days = onCall.doulas.map((doula) => {
		const left = doula.onCall.filter(({ end }) => end >= today);
		const none = doula.onCall.length > 0 ? 'No more on-call days' : 'No on-call days';
		return { label: nameOf(doula), value: listWords(left) || none };
	});
	const away = onCall.gaps
		.filter((gap) => new Date(gap.endsAt) > now)
		.map((gap) => ({
			label: `${personWords(gap.staffId, gap.staffName, readerId, true)}, away`,
			value: `${formatGapTimes(gap.startsAt, gap.endsAt, timeZone, now)}, ${coveringWords(Boolean(gap.coveringStaffName), { staffId: gap.coveringStaffId, name: gap.coveringStaffName }, readerId)}`
		}));
	return { title: 'On call', line: tonightLine(onCall, readerId, now), rows: [...days, ...away] };
}
