/**
 * A date of birth as three boxes, the way a person remembers one --
 * GOV.UK's Dates pattern, and #466's replacement for the single
 * `type="date"` control intake carried before it.
 *
 * ## Why this is not a component's private business
 *
 * The composition rule is Postel's Law, written out on #466: one or two
 * digits for the month and the day, two or four for the year, all
 * accepted and normalized on the way to storage. That is a decision with
 * edge cases -- a two-digit year has to be resolved against something,
 * and 30 February parses as 2 March if nobody stops it -- so it lives in
 * a module a unit test can exercise directly, and `DateFields.svelte`
 * only renders boxes.
 *
 * ## The two-digit year
 *
 * `24` means 2024 and `76` means 1976, resolved on a sliding window: a
 * two-digit year at or below the current year's own last two digits is
 * this century, anything above it is the last one. A Client born in
 * 2030 does not exist yet, and one born in 1930 does, so the window
 * errs the only way that is ever right today.
 */

import { groupsOf } from '#lib/regexGroups.js';

/** The three boxes, exactly as typed. Strings rather than numbers: a
 * half-typed `0` is a real intermediate state, and a control that
 * silently turns `07` into `7` under the cursor is the formatting
 * defect this pattern exists to avoid. */
export interface DateParts {
	month: string;
	day: string;
	year: string;
}

export const EMPTY_DATE_PARTS: DateParts = { month: '', day: '', year: '' };

/** Splits a stored `"YYYY-MM-DD"` back into the three boxes, so a value
 * carried in from the search that fronts intake (#498) is shown as it
 * will be edited. Anything that is not that shape -- including the empty
 * string -- comes back as three empty boxes rather than throwing: this
 * reads a value, it does not police one. */
export function splitDate(value: string): DateParts {
	const match = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/.exec(value.trim());
	if (match === null) return { ...EMPTY_DATE_PARTS };
	return groupsOf(match, 'month', 'day', 'year');
}

/** Which box a refusal belongs to, so the error summary's `#id` link
 * lands on the box that has to change rather than on the group. */
export type DateField = 'month' | 'day' | 'year';

/**
 * The id of one box in the group named `name` -- the shape
 * `DateFields.svelte` gives each of its three controls.
 *
 * It is exported because an error summary entry has to name one: its
 * entries are fragment links, and a `<fieldset>` is not something HTML's
 * fragment-focusing steps can focus, so a group's refusal points at the
 * box that has to change rather than at the group. Two forms compose one
 * (#807) and one of them also maps a BFF refusal onto a box, so the
 * suffix is written here rather than in three places.
 */
export function dateFieldId(name: string, field: DateField): string {
	return `${name}-${field}`;
}

const DATE_FIELDS: DateField[] = ['month', 'day', 'year'];

/**
 * Reads a group's refusal back out of the one `FormError` array
 * `ErrorSummary` renders, rather than a form tracking it a second time
 * beside that array -- so a refusal the BFF names lands on a box exactly
 * the way a locally composed one does, and neither can drift from the
 * summary's own wording.
 *
 * Structurally typed rather than importing `FormError`: what this needs
 * is a message and an id, and a plain module has no business importing a
 * component's type to say so. An entry naming anything else -- including
 * the group's own `-error` id -- is not this group's refusal and is
 * passed over.
 */
export function dateGroupRefusal(
	errors: readonly { message: string; targetId?: string; alsoTargetIds?: readonly string[] }[],
	name: string
): { message: string; field: DateField; fields: DateField[] } | undefined {
	for (const entry of errors) {
		const field = DATE_FIELDS.find((candidate) => entry.targetId === dateFieldId(name, candidate));
		if (field === undefined) continue;
		const also = DATE_FIELDS.filter((candidate) => entry.alsoTargetIds?.includes(dateFieldId(name, candidate)));
		return { message: entry.message, field, fields: [field, ...also] };
	}
	return undefined;
}

export type DateResult =
	| { ok: true; value: string }
	| { ok: false; message: string; field: DateField; fields: DateField[] };

type DateRefusal = Extract<DateResult, { ok: false }>;

function refusal(message: string, ...fields: [DateField, ...DateField[]]): DateRefusal {
	return { ok: false, message, field: fields[0], fields };
}

/**
 * One entry for the error summary: its link lands on the first wrong box,
 * and `alsoTargetIds` names the others so `dateGroupRefusal` can mark every
 * wrong box, not only the one the link points at.
 */
export function dateRefusalError(
	name: string,
	result: DateRefusal
): { message: string; targetId: string; alsoTargetIds: string[] } {
	return {
		message: result.message,
		targetId: dateFieldId(name, result.field),
		alsoTargetIds: result.fields.slice(1).map((field) => dateFieldId(name, field))
	};
}

const DIGITS = /^\d+$/;

function resolveYear(typed: string, today: Date): number {
	const year = Number(typed);
	if (typed.length === 4) return year;
	const currentTwoDigit = today.getFullYear() % 100;
	const century = year <= currentTwoDigit ? 2000 : 1900;
	return century + year;
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

/**
 * Composes the three boxes into the `"YYYY-MM-DD"` string
 * `client.Record.DateOfBirth` expects.
 *
 * Three boxes left blank is not a refusal -- ADR-0017 requires only a
 * given name, and #466 made the save free -- so it composes to the empty
 * string, which is what the endpoint stores as "not asked yet".
 *
 * `label` is the field's own noun, so the message can start with it the
 * way GOV.UK's error rules ask ("Date of birth must be a real date").
 * `today` is injected rather than read, so the sliding two-digit window
 * is testable without waiting a year.
 */
export function joinDate(
	parts: DateParts,
	label = 'Date of birth',
	today: Date = new Date()
): DateResult {
	const composed = composeDay(parts, label, [2, 4], (year) => resolveYear(year, today));
	if (!composed.ok) return composed;
	if (composed.value === '') return { ok: true, value: '' };

	if (composed.day.getTime() > today.getTime()) {
		return refusal(`${label} must be in the past`, 'year');
	}

	return { ok: true, value: composed.value };
}

/**
 * Composes the three boxes into a `"YYYY-MM-DD"` calendar day that may
 * fall on either side of today -- a due date (#2013), which is usually
 * ahead and, for an overdue birth, sometimes just behind.
 *
 * Two things differ from `joinDate`, and both are about the year. There
 * is no "must be in the past", and the year must be typed as four
 * digits: `joinDate`'s two-digit window resolves a year above this one
 * to the last century, which is right for a birthday and would turn a
 * due date of `27` into 1927. A due date sits a year or so either side
 * of today, so no window reads a two-digit year safely in both
 * directions, and asking for all four is the honest refusal.
 */
export function joinCalendarDay(parts: DateParts, label: string): DateResult {
	const composed = composeDay(parts, label, [4], Number);
	if (!composed.ok) return composed;
	return { ok: true, value: composed.value };
}

/**
 * The checks the two composers share: blank boxes compose to `''`, a
 * missing box is named, each box holds digits of an allowed width, and
 * the day exists. `yearWidths` and `resolve` are the one place they
 * differ.
 */
function composeDay(
	parts: DateParts,
	label: string,
	yearWidths: number[],
	resolve: (typedYear: string) => number
): DateRefusal | { ok: true; value: string; day: Date } {
	const month = parts.month.trim();
	const day = parts.day.trim();
	const year = parts.year.trim();

	if (month === '' && day === '' && year === '') return { ok: true, value: '', day: new Date(NaN) };

	const typedParts: [DateField, string][] = [
		['month', month],
		['day', day],
		['year', year]
	];
	for (const [field, typed] of typedParts) {
		if (typed === '') return refusal(`${label} must include a ${field}`, field);
	}

	for (const [field, typed] of typedParts) {
		const widths = field === 'year' ? yearWidths : [1, 2];
		if (!DIGITS.test(typed) || !widths.includes(typed.length)) {
			return refusal(`${label} must be a real date`, field);
		}
	}

	const monthNumber = Number(month);
	const dayNumber = Number(day);
	const yearNumber = resolve(year);

	const isMonthWrong = monthNumber < 1 || monthNumber > 12;
	const daysInMonth = isMonthWrong ? 31 : new Date(yearNumber, monthNumber, 0).getDate();
	const isDayWrong = dayNumber < 1 || dayNumber > daysInMonth;
	if (isMonthWrong && isDayWrong) {
		return refusal('Month must be between 1 and 12, and day between 1 and 31', 'month', 'day');
	}
	if (isMonthWrong) return refusal('Month must be between 1 and 12', 'month');
	if (isDayWrong) return refusal(`Day must be between 1 and ${daysInMonth}`, 'day');

	const composed = new Date(yearNumber, monthNumber - 1, dayNumber);

	return {
		ok: true,
		value: `${String(yearNumber).padStart(4, '0')}-${pad(monthNumber)}-${pad(dayNumber)}`,
		day: composed
	};
}
