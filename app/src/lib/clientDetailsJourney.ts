/**
 * A Client's other details, added from her record (#1610, ADR-0017's
 * amendment of 2026-10-02).
 *
 * Intake asks for the name; the date of birth, the email address, the
 * phone number, the address and the Practice's own sections are added
 * afterward, as one journey of question pages that saves as one edit
 * through `api/internal/client/edit.go`'s full-record `PUT`. The rules
 * that decide what that one edit sends are here, pure, so a spec can
 * read them without a page in front of them.
 *
 * ## The one way to change her record
 *
 * Since #2048 the journey is the only way to change a Client's record:
 * the Edit form is retired, and each row of her record has a Change that
 * opens the question for that row. So the journey asks the name too, and
 * a question cleared on its page clears the value on file -- every
 * question starts from the record (`answersOnFile`), so a blank there is
 * one the reader made. The given name is the one value that cannot be
 * cleared, and its question refuses a blank. A value under a field the
 * Practice has archived is never asked, so it is always the one on file.
 */

import type { ClientEditFields } from './client.js';
import type { ClientDetail, ClientDetailRead, ClientRecord, ResolvedField } from './clientDetail.js';
import { firstName } from './personName.js';
import type { ClientFactKey } from './clientOutcomes.js';
import type { FieldValue, IntakeAnswers } from './intakeDraft.svelte.js';
import type { Answer, AnswerSection } from './components/templates/CheckAnswers.types.js';
import { fieldValueText, structuralAnswers } from './intakeAnswers.js';
import {
	CHANGE_QUERY,
	DETAILS_STEPS,
	sectionSlug,
	sectionStepId,
	type IntakeSection,
	type StructuralStep,
	type TextColumn
} from './intakeJourney.js';

/**
The columns the journey asks, in the order it asks them.
*/
const ASKED_COLUMNS: readonly TextColumn[] = DETAILS_STEPS.flatMap((step) =>
	step.questions.map((question) => question.key)
);

/** The four parts of an address a person has. The second line is the
 * one that may not exist, which is why it is not here. */
const ADDRESS_PARTS = ['addressLine1', 'addressLocality', 'addressRegion', 'addressPostalCode'] as const;

const SECTION_HEADER = 'section_header';

function storedValues(record: ClientRecord): Record<string, FieldValue> {
	const values = record.fieldValues;
	if (values === null || typeof values !== 'object') return {};
	return { ...(values as Record<string, FieldValue>) };
}

/** Whether an answer says nothing. A box left unticked says no, which is
 * an answer, so only an empty string or an empty choice is blank. */
function isBlank(value: unknown): boolean {
	if (value === undefined || value === null) return true;
	if (typeof value === 'string') return value.trim() === '';
	if (Array.isArray(value)) return value.length === 0;
	return false;
}

/**
The record on file, as the answers each question page starts from.
*/
export function answersOnFile(record: ClientRecord): IntakeAnswers {
	return {
		givenName: record.givenName,
		familyName: record.familyName,
		preferredName: record.preferredName,
		email: record.email,
		phone: record.phone,
		addressLine1: record.addressLine1,
		addressLine2: record.addressLine2,
		addressLocality: record.addressLocality,
		addressRegion: record.addressRegion,
		addressPostalCode: record.addressPostalCode,
		dateOfBirth: record.dateOfBirth,
		fieldValues: storedValues(record)
	};
}

/**
 * The one edit a save sends: the record on file, with each answer the
 * journey was given laid over it, a blank one included. `askedFieldIds`
 * are the Practice's active questions, the only Practice-defined values
 * the journey may write; a question the draft holds no answer to keeps
 * the value on file.
 */
export function detailsToSave(
	record: ClientRecord,
	answers: IntakeAnswers,
	askedFieldIds: readonly string[]
): IntakeAnswers & ClientEditFields {
	const saved = answersOnFile(record);
	for (const column of ASKED_COLUMNS) {
		saved[column] = answers[column];
	}
	const given: Partial<IntakeAnswers['fieldValues']> = answers.fieldValues;
	for (const fieldId of askedFieldIds) {
		const value = given[fieldId];
		if (value !== undefined) saved.fieldValues[fieldId] = value;
	}
	return saved;
}

/**
 * Whether every question the journey asks has an answer on file: the
 * name's optional parts, the date of birth, the email address, the phone
 * number, an address, and each question the Practice still asks. What
 * decides whether the link says "Add" or "Change".
 */
export function hasEveryDetail(record: ClientDetail): boolean {
	return unansweredStepIds(record).length === 0;
}

/**
Whether the run's name question is the preferred name alone: both other names are on file (#2754).
*/
export function isPreferredNameAskedAlone(record: ClientDetail): boolean {
	return !isBlank(record.givenName) && !isBlank(record.familyName) && isBlank(record.preferredName);
}

function isAddressMissing(record: ClientRecord): boolean {
	return ADDRESS_PARTS.some((part) => isBlank(record[part]));
}

/**
 * The steps of the run (#2754): the ones with no answer on file, in the
 * order her record draws them -- the name while her family name or her
 * preferred name is blank, date of birth, email address, phone number,
 * address, then each Practice section with a question still blank. The
 * given name is always on file, so it never brings the name in alone. A
 * step is named by its id, as `intakeStepList` names it.
 */
export function unansweredStepIds(record: ClientDetail): string[] {
	const ids: string[] = [];
	if (isBlank(record.familyName) || isBlank(record.preferredName)) ids.push('name');
	if (isBlank(record.dateOfBirth)) ids.push('date-of-birth');
	if (isBlank(record.email)) ids.push('email');
	if (isBlank(record.phone)) ids.push('phone');
	if (isAddressMissing(record)) ids.push('address');
	const sectionOf = fieldSectionIndexes(record.resolvedFields);
	const sections = new Set<number>();
	for (const field of record.resolvedFields) {
		if (field.type === SECTION_HEADER || field.note !== undefined || !isBlank(field.value)) continue;
		sections.add(sectionOf.get(field.fieldId)!);
	}
	const ordered = [...sections].toSorted((a, b) => a - b);
	for (const index of ordered) ids.push(sectionStepId(index));
	return ids;
}

/**
Whether a Practice question is one the run asks: no answer on file.
*/
export function isFieldUnanswered(record: ClientDetail, fieldId: string): boolean {
	return isBlank(record.resolvedFields.find((field) => field.fieldId === fieldId)?.value);
}

/**
 * Which facts a save changed, read off the record it returned against the
 * record on file, so the line on the record names what the person changed
 * and nothing she only passed over (#2754).
 */
const FACT_COLUMNS: readonly (readonly [ClientFactKey, readonly (keyof ClientRecord)[]])[] = [
	['givenName', ['givenName']],
	['familyName', ['familyName']],
	['preferredName', ['preferredName']],
	['dateOfBirth', ['dateOfBirth']],
	['email', ['email']],
	['phone', ['phone']],
	['address', ['addressLine1', 'addressLine2', 'addressLocality', 'addressRegion', 'addressPostalCode']]
];

export function factsChanged(before: ClientRecord, after: ClientRecord): ClientFactKey[] {
	const keys = FACT_COLUMNS.filter(([, columns]) => columns.some((column) => before[column] !== after[column])).map(
		([key]) => key
	);
	if (JSON.stringify(storedValues(before)) !== JSON.stringify(storedValues(after))) keys.push('answers');
	return keys;
}

/** Which of the facts a save changed it left blank: those were removed,
 * not saved. A Practice's answers are never named this way. */
export function factsRemoved(before: ClientRecord, after: ClientRecord): ClientFactKey[] {
	return FACT_COLUMNS.filter(
		([, columns]) =>
			columns.some((column) => before[column] !== after[column]) && columns.every((column) => isBlank(after[column]))
	).map(([key]) => key);
}

function askedQuestions(record: ClientDetail, step: StructuralStep) {
	if (step.slug !== 'name') return step.questions;
	return step.questions.filter((question) => question.key !== 'givenName' && isBlank(record[question.key]));
}

/**
 * What the run's last page lists (#2754): each question the run asked and
 * the person answered, with its Change. A question passed over with a
 * blank is not listed, and neither is anything that was already on file.
 */
export function runAnswerSections(
	record: ClientDetail,
	answers: IntakeAnswers,
	sections: IntakeSection[],
	basePath: string
): AnswerSection[] {
	const asked = unansweredStepIds(record);
	const steps = DETAILS_STEPS.filter(
		(step) =>
			asked.includes(step.slug) && askedQuestions(record, step).some((question) => !isBlank(answers[question.key]))
	);
	const structural = structuralAnswers(answers, basePath, steps).map((row) =>
		row.changes === 'name' && isPreferredNameAskedAlone(record)
			? { ...row, label: 'Preferred name', value: answers.preferredName.trim(), changes: 'preferred name' }
			: row
	);
	const own = sections.flatMap((section, index): Answer[] => {
		if (!asked.includes(sectionStepId(index))) return [];
		const given = section.fields.filter(
			(field) => isFieldUnanswered(record, field.id) && !isBlank(answers.fieldValues[field.id])
		);
		if (given.length === 0) return [];
		return [
			{
				label: section.heading,
				value: given.map((field) => `${field.label}: ${fieldValueText(field, answers.fieldValues[field.id])}`).join('. '),
				changes: section.heading,
				changeHref: `${basePath}/${sectionSlug(index)}?${CHANGE_QUERY}`
			}
		];
	});
	const rows = [...structural, ...own];
	return rows.length > 0 ? [{ answers: rows }] : [];
}

/** The words of the link that opens the journey, on her record and on
 * her Engagement's page. It names her, so it reads on its own, by her
 * first name: each page's heading already names her in full (#2115). */
export function detailsLinkLabel(record: ClientDetail): string {
	const verb = hasEveryDetail(record) ? 'Change' : 'Add';
	return `${verb} ${firstName(record)}'s details`;
}

/** The query a link on an Engagement's page carries, so the journey
 * returns there (#1610). */
export const ENGAGEMENT_PARAMETER = 'engagement';

/**
An id, and nothing that could make a path of its own.
*/
const ID_PATTERN = /^[\w-]+$/;

/** The Engagement whose page opened the journey, read off the query
 * string. Only an id is accepted, so the URL can name an Engagement but
 * can never name an address for Back to go to. */
export function engagementOrigin(search: Pick<URLSearchParams, 'get'>): string | undefined {
	const value = search.get(ENGAGEMENT_PARAMETER) ?? '';
	return ID_PATTERN.test(value) ? value : undefined;
}

/** The query a Change on her record carries to the journey's door, naming
 * the question it opens (#2048). */
export const STEP_PARAMETER = 'step';

/**
A Practice section's slug, and nothing else with a slash in it.
*/
const SECTION_SLUG_PATTERN = /^sections\/\d+$/;

/** The question a Change on her record names, read off the query string.
 * Only a step the journey has is accepted, so the URL can name a
 * question but can never name an address of its own. */
export function stepOrigin(search: Pick<URLSearchParams, 'get'>): string | undefined {
	const value = search.get(STEP_PARAMETER) ?? '';
	if (DETAILS_STEPS.some((step) => step.slug === value)) return value;
	return SECTION_SLUG_PATTERN.test(value) ? value : undefined;
}

/** The query that names the one box an "Add" on her record opens the
 * question at, where the question asks more than one. */
export const FIELD_PARAMETER = 'field';

/**
The box named by the query string, an id and nothing else.
*/
export function fieldOrigin(search: Pick<URLSearchParams, 'get'>): string | undefined {
	const value = search.get(FIELD_PARAMETER) ?? '';
	return ID_PATTERN.test(value) ? value : undefined;
}

/**
 * Which of the journey's section pages asks each Practice field on her
 * record, by field id (#2048). Her record lists a field the Practice has
 * archived when she holds a value under it (marked with a `note`), and
 * the journey never asks one, so this counts sections the way
 * `intakeSections` does: over the asked fields alone, a header opening a
 * new section only once the one before it holds a field. An archived
 * field has no entry, so its row has no Change.
 */
export function fieldSectionIndexes(fields: readonly ResolvedField[]): Map<string, number> {
	const indexes = new Map<string, number>();
	let section = 0;
	let isSectionEmpty = true;
	for (const field of fields) {
		if (field.note !== undefined) continue;
		if (field.type === SECTION_HEADER) {
			if (!isSectionEmpty) section += 1;
			isSectionEmpty = true;
			continue;
		}
		indexes.set(field.fieldId, section);
		isSectionEmpty = false;
	}
	return indexes;
}

/** Whether the journey can be offered at all: only to a live record. An
 * erased record has no key to seal an edit under (ADR-0027), and a merged
 * one is a tombstone (ADR-0040); `edit.go` refuses both, so neither shows
 * the link. */
export function canAddDetails(record: ClientDetailRead): record is Extract<ClientDetailRead, { standing: 'live' }> {
	return record.standing === 'live';
}
