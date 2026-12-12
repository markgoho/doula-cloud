import type { ResolvedField } from '#lib/clientDetail.js';
import { formatPhoneNumber } from '#lib/contactDetails.js';
import { formatCalendarDay } from '#lib/dates.js';
import { STRUCTURAL_QUESTIONS, type TextColumn } from '#lib/intakeJourney.js';
import { fullName } from '#lib/personName.js';

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

type Side = Readonly<Record<TextColumn, string>>;

export interface AnswerPair {
	label: string;
	kept: unknown;
	closed: unknown;
}

export interface JoinResult {
	name: string;
	rows: { label: string; value: string }[];
	hasDropped: boolean;
	isUnchanged: boolean;
}

interface JoinResultOptions {
	answers?: AnswerPair[];
	dropped?: (value: string) => string;
}

export const KEPT_STAYS = "The kept record's details stay. The other record only fills in what the kept record leaves blank.";

export const DROPPED_ADVICE =
	'To keep a value that is not kept, change that detail on the kept record first, then join the two records.';

function readable(key: TextColumn, value: string): string {
	if (key === 'phone') return formatPhoneNumber(value);
	if (key === 'dateOfBirth' && CALENDAR_DAY.test(value)) return formatCalendarDay(value);
	return value;
}

function answerWords(value: unknown): string {
	if (typeof value === 'string') return value.trim();
	if (Array.isArray(value)) return value.join(', ');
	if (typeof value === 'boolean') return value ? 'Yes' : 'No';
	return '';
}

function otherRecordNotKept(value: string): string {
	return `${value} on the other record is not kept.`;
}

/**
 * What each fact holds after two records join, under the rule the BFF's
 * `fold` applies: the kept record's value stays, and the closed record's
 * value fills a fact the kept record leaves blank. A closed value that
 * differs from a kept one is named as not kept, so no row hides a loss.
 */
export function joinResult(kept: Side, closed: Side, { answers = [], dropped = otherRecordNotKept }: JoinResultOptions = {}): JoinResult {
	const rows: JoinResult['rows'] = [];
	let hasDropped = false;
	let isUnchanged = true;

	function add(label: string, keptValue: string, closedValue: string): void {
		if (keptValue === '' && closedValue === '') return;
		if (keptValue === '') {
			isUnchanged = false;
			rows.push({ label, value: `Not set → ${closedValue}` });
		} else if (closedValue === '' || closedValue === keptValue) {
			rows.push({ label, value: `Stays ${keptValue}` });
		} else {
			hasDropped = true;
			isUnchanged = false;
			rows.push({ label, value: `Stays ${keptValue}. ${dropped(closedValue)}` });
		}
	}

	const after = { ...kept };
	for (const { key, label } of STRUCTURAL_QUESTIONS) {
		const keptValue = kept[key].trim();
		const closedValue = closed[key].trim();
		add(label, readable(key, keptValue), readable(key, closedValue));
		if (keptValue === '') after[key] = closedValue;
	}
	for (const answer of answers) add(answer.label, answerWords(answer.kept), answerWords(answer.closed));

	return { name: fullName(after), rows, hasDropped, isUnchanged };
}

/**
 * The Practice's questions the BFF's plan lists, each with the answer the
 * kept record holds and the one the closed record holds.
 */
export function answerPairs(
	questions: { fieldId: string; label: string }[],
	keptFields: ResolvedField[],
	closedFields: ResolvedField[]
): AnswerPair[] {
	return questions.map(({ fieldId, label }) => ({
		label,
		kept: keptFields.find((field) => field.fieldId === fieldId)?.value,
		closed: closedFields.find((field) => field.fieldId === fieldId)?.value
	}));
}
