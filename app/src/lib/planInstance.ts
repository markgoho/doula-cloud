/**
 * A Client's filled-out Care Plan or Birth Plan for an Engagement (see
 * docs/adr/0001-practice-defined-plan-templates.md). This module holds the
 * load/create/save orchestration for the Engagement view's Care Plan and
 * Birth Plan sections, decoupled from SvelteKit and the DOM so it can be
 * unit-tested directly -- the same shape as planTemplate.ts.
 */
import type { Fetcher } from './fetcher.js';

import type { Field,  } from './planTemplate.js';
import { refusalError } from './formErrors.js';
import { fetchBlob } from './blobDownload.js';
import type { PlansAnswerConflictResponse, PlansInstanceResponse, PlansMasthead } from './bff.generated.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';

const INSTANCE = 'GET /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}' as const;
const CREATE = 'POST /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}' as const;
const SAVE_CHANGES = 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}' as const;
const ANSWER = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}/answers/{fieldId}' as const;
const CLIENT_BIRTH_PLAN = 'GET /api/portal/engagements/{engagementId}/birth-plan' as const;
const CLIENT_BIRTH_PLAN_PDF = 'GET /api/portal/engagements/{engagementId}/birth-plan/pdf' as const;
const PLAN_PDF = 'GET /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}/pdf' as const;
const ACKNOWLEDGE = 'POST /api/portal/engagements/{engagementId}/birth-plan/acknowledge' as const;

/** A Plan Instance's filled-in values, keyed by field id. Value shape
 * depends on the field's type: string for short_text/long_text/
 * single_select, string[] for multi_select, boolean for checkbox. A
 * section_header field never has an answer. Matches the Go BFF's
 * `plans.Answers` shape exactly (api/internal/plans/instance.go). */
export type Answers = Record<string, unknown>;

export type Instance = PlansInstanceResponse;

/** Whose Birth Plan it is, who her Doula is, whose Practice wrote it, and
 * when it last changed (#2209, #2355) -- the Go BFF's `plans.Masthead`,
 * the same facts its PDF opens with. `clientName` is her legal name, the
 * document name (ADR-0017); `doulas` is everyone on the Engagement, the
 * set the Engagement hub's Doula row names, and empty while nobody is;
 * `changedOn` is `YYYY-MM-DD`, already a day in the
 * Practice's zone, so it is rendered with `formatCalendarDay`, never as
 * an instant. */
export type Masthead = PlansMasthead;

/** Reads fieldId's raw stored value out of answers as a string, or '' if
 * unset/mistyped -- shared by PlanInstanceForm.svelte (editable) and
 * PlanInstanceView.svelte (read-only) so both read Answers the same way and
 * only differ in how they format a missing value. */
export function answerText(answers: Answers, fieldId: string): string {
	const value = answers[fieldId];
	return typeof value === 'string' ? value : '';
}

/**
Reads fieldId's raw stored checkbox value out of answers.
*/
export function isAnswerChecked(answers: Answers, fieldId: string): boolean {
	return answers[fieldId] === true;
}

/** Reads fieldId's raw stored multi_select value out of answers, or []
 * if unset/mistyped. */
export function answerOptions(answers: Answers, fieldId: string): string[] {
	const value = answers[fieldId];
	return Array.isArray(value) ? (value as string[]) : [];
}

/** Loads the Plan Instance for engagementId + planType, or null if none
 * has been created yet (a 404 from GetInstanceHandler) -- callers use that
 * to show a "Create" control instead of the fill-out form. Throws with the
 * response body text on any other non-2xx response. */
export async function loadInstance(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	planType: string
): Promise<Instance | undefined> {
	const response = await fetcher(...routeRequest(INSTANCE, { practiceId, engagementId, planType }));
	if (response.status === 404) {
		return undefined;
	}
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(INSTANCE, response);
}

/** Creates the Plan Instance for engagementId + planType, snapshotting the
 * Practice's current Plan Template fields server-side. Throws with the
 * response body text on a non-2xx response (e.g. the Practice has no
 * template for planType yet). */
export async function createInstance(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	planType: string
): Promise<Instance> {
	const response = await fetcher(...routeRequest(CREATE, { practiceId, engagementId, planType }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(CREATE, response);
}

export interface AnswerChange {
	fieldId: string;
	was?: unknown;
	answer?: unknown;
}

function canonical(value: unknown): string {
	if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return '';
	if (!Array.isArray(value)) return JSON.stringify(value);
	return JSON.stringify((value as string[]).toSorted((a, b) => a.localeCompare(b)));
}

export function changedAnswers(opened: Answers, draft: Answers): AnswerChange[] {
	const fieldIds = new Set([...Object.keys(opened), ...Object.keys(draft)]);
	return [...fieldIds]
		.filter((fieldId) => canonical(opened[fieldId]) !== canonical(draft[fieldId]))
		.map((fieldId) => ({ fieldId, was: opened[fieldId], answer: draft[fieldId] }));
}

export class AnswerConflictError extends Error {
	readonly conflicts: string[];
	readonly answers: Instance['answers'];

	constructor(message: string, conflicts: string[], answers: Instance['answers']) {
		super(message);
		this.name = 'AnswerConflictError';
		this.conflicts = conflicts;
		this.answers = answers;
	}
}

/** Writes the changed answers of the Plan Instance for engagementId +
 * planType, and leaves every other answer as it is saved. */
export async function saveAnswers(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	planType: string,
	changes: AnswerChange[]
): Promise<Instance> {
	const response = await fetcher(
		...routeRequest(SAVE_CHANGES, { practiceId, engagementId, planType }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ changes })
		})
	);
	if (response.status === 409) {
		const refusal = (await response.clone().json()) as Partial<PlansAnswerConflictResponse>;
		if (refusal.conflicts) {
			throw new AnswerConflictError(refusal.message ?? '', refusal.conflicts, refusal.answers ?? {});
		}
	}
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(SAVE_CHANGES, response);
}

/** Sets or clears one answer of the Plan Instance for engagementId +
 * planType (#3032): the BFF changes that question and leaves every other
 * answer as it holds it, so a colleague's save of another question made
 * since this screen read the plan is kept. An empty string or an empty
 * array clears the answer. Throws with the response body text on a
 * non-2xx response. */
export async function saveAnswer(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	planType: string,
	fieldId: string,
	value: unknown
): Promise<Instance> {
	const isEmpty = value === '' || (Array.isArray(value) && value.length === 0);
	const response = await fetcher(
		...routeRequest(ANSWER, { practiceId, engagementId, planType, fieldId }, {
			headers: { 'Content-Type': 'application/json' },
			// eslint-disable-next-line unicorn/no-null
			body: JSON.stringify({ answer: isEmpty ? null : value })
		})
	);
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(ANSWER, response);
}

/** The words an answer reads in, or undefined while the question has none:
 * a text or a chosen option as typed, several options joined, a checkbox as
 * Yes or No. */
export function answerWords(field: Pick<Field, 'id' | 'type'>, answers: Answers): string | undefined {
	if (answers[field.id] === undefined) return undefined;
	if (field.type === 'checkbox') return isAnswerChecked(answers, field.id) ? 'Yes' : 'No';
	if (field.type === 'multi_select') {
		const options = answerOptions(answers, field.id);
		return options.length > 0 ? options.join(', ') : undefined;
	}
	const text = answerText(answers, field.id);
	return text === '' ? undefined : text;
}

/** Loads the Client-portal read-only Birth Plan view for engagementId, or
 * null if Staff hasn't created one yet (a 404 from ClientGetBirthPlanHandler).
 * Throws with the response body text on any other non-2xx response --
 * including a 403 for an Engagement the caller isn't linked to, which
 * clientauth.Middleware has already rejected before this ever runs. */
export async function loadClientBirthPlan(fetcher: Fetcher, engagementId: string): Promise<Instance | null> {
	const response = await fetcher(...routeRequest(CLIENT_BIRTH_PLAN, { engagementId }));
	if (response.status === 404) {
		// null (not-yet-created) is distinct from the caller's own `undefined` (not-yet-loaded) state.
		// eslint-disable-next-line unicorn/no-null
		return null;
	}
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(CLIENT_BIRTH_PLAN, response);
}

/** Confirms the Client-portal caller has read her Birth Plan for
 * engagementId (#301, v1: acknowledgment only). Repeatable -- calling it
 * again after already acknowledging just refreshes clientAcknowledgedAt.
 * Throws with the response body text on a non-2xx response. */
export async function acknowledgeClientBirthPlan(fetcher: Fetcher, engagementId: string): Promise<Instance> {
	const response = await fetcher(...routeRequest(ACKNOWLEDGE, { engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(ACKNOWLEDGE, response);
}

/** Downloads a rendered PDF of the Birth Plan for engagementId from the
 * Client-portal route (#306) -- a Blob, not JSON, mirroring contract.ts's
 * downloadClientSignedContractPdf. Built fresh on every request, never
 * stored server-side, so this always reflects the Birth Plan's current
 * answers. Throws with the response body text on a non-2xx response
 * (e.g. no Birth Plan created yet). */
export async function downloadClientBirthPlanPdf(fetcher: Fetcher, engagementId: string): Promise<Blob> {
	return fetchBlob(fetcher, routePath(CLIENT_BIRTH_PLAN_PDF, { engagementId }));
}

/** Downloads a rendered PDF of the Birth Plan for engagementId from the
 * Practice route (#306) -- mirrors downloadClientBirthPlanPdf above.
 * Birth Plan only, not generic over plan type: Care Plan has no
 * Client-facing surface for this PDF to mirror, so the BFF route itself
 * refuses anything but birth_plan (api/internal/plans/pdf.go), and this
 * function never gives a caller the chance to ask for another type. */
export async function downloadBirthPlanPdf(fetcher: Fetcher, practiceId: string, engagementId: string): Promise<Blob> {
	return fetchBlob(fetcher, routePath(PLAN_PDF, { practiceId, engagementId, planType: 'birth_plan' }));
}

/** How far a Plan is answered, in the words the Engagement page's read
 * view shows (#2004): "Complete" once every question has an answer,
 * otherwise "3 of 14 questions answered". A section header asks nothing,
 * so it is not counted. */
export function planProgress(fields: readonly Field[], answers: Answers): string {
	const questions = fields.filter((field) => field.type !== 'section_header');
	if (questions.length === 0) return 'This Plan asks no questions.';
	const answered = questions.filter((field) => answers[field.id] !== undefined).length;
	if (answered === questions.length) return 'Complete';
	const noun = questions.length === 1 ? 'question' : 'questions';
	return `${answered} of ${questions.length} ${noun} answered`;
}

/** Sets or clears the answer for fieldId within answers, returning a new
 * object (answers is never mutated) -- an empty string or an empty array
 * clears the answer entirely, so a field left blank doesn't round-trip as
 * a stored blank value. */
export function setAnswer(answers: Answers, fieldId: string, value: unknown): Answers {
	const isEmpty = value === '' || (Array.isArray(value) && value.length === 0);
	const next = { ...answers };
	if (isEmpty) {
		delete next[fieldId];
	} else {
		next[fieldId] = value;
	}
	return next;
}

/** Toggles option within the multi_select answer currently stored for
 * fieldId, returning a new Answers object. */
export function toggleMultiSelectOption(answers: Answers, fieldId: string, option: string): Answers {
	const current = Array.isArray(answers[fieldId]) ? (answers[fieldId] as string[]) : [];
	const next = current.includes(option) ? current.filter((o) => o !== option) : [...current, option];
	return setAnswer(answers, fieldId, next);
}

export { type Field } from './planTemplate.js';