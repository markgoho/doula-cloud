/**
 * What a question page needs to know about the journey it is in (#1610).
 *
 * The date of birth, the email address, the phone number, the address
 * and a Practice's own sections are a Client's details, added from her
 * record (#1610, ADR-0017's amendment of 2026-10-02). Intake asked them
 * too until #1611 made it one question, the name. Each question is one
 * component in this folder, and the journey hands it one of these.
 *
 * The journey's object reads its own module state: the continuum sweep
 * mounts a route with no layout in front of it, so a route's fixture
 * seeds that state at import time.
 */

import type { IntakeDraft } from '#lib/intakeDraft.svelte.js';
import {
	CHANGE_PARAMETER,
	CHANGE_VALUE,
	RECORD_VALUE,
	type IntakeSection,
	type IntakeStep
} from '#lib/intakeJourney.js';

export interface QuestionJourney {
	/**
	Names the rail's landmark on every page of the journey.
	*/
	readonly label: string;
	/**
	 * The line above each page's question that says whose record it is, and
	 * the second fact that tells two namesakes apart (#2754). Unset in
	 * intake, which has no record yet.
	 */
	readonly caption?: string;
	/**
	 * Whether a Practice question is asked here. Unset asks every one; the
	 * details run asks only the ones with no answer on file.
	 */
	isAsked?(fieldId: string): boolean;
	/**
	Whether the name question asks the preferred name alone (#2754). Unset asks all three.
	*/
	readonly isPreferredNameAskedAlone?: boolean;
	/**
	What has been typed so far, and the steps walked.
	*/
	readonly draft: IntakeDraft;
	/**
	Every step of the journey, the Practice's own sections included.
	*/
	readonly steps: IntakeStep[];
	/**
	The Practice's own sections, one page each.
	*/
	readonly sections: IntakeSection[];
	/**
	Whether the steps are known yet.
	*/
	readonly isReady: boolean;
	/**
	The path each step's slug is under.
	*/
	readonly basePath: string;
	/**
	Where the first question's Back goes: the screen that opened the journey.
	*/
	readonly exitHref: string;
	/** What the Client is called on this page (#463's rule, with no
	 * pronoun in it). */
	readonly knownAs: string;
	/**
	 * Saves the draft as it stands, from a question a Change on her record
	 * opened (#2048). `returnHref` is the question's own address, where the
	 * duplicate check's Back goes. Throws a refusal for the page to show.
	 */
	save(returnHref: string): Promise<void>;
}

/**
 * The `name` the date-of-birth question's three boxes share, which is
 * also what each box's id is built from (`<name>-day`).
 */
export const DATE_OF_BIRTH_GROUP = 'intake-date-of-birth';

/** What `page.url.searchParams` hands out: a `URLSearchParams` with its
 * mutators removed (`svelte/prefer-svelte-reactivity` bans the mutable
 * one in reactive code). Read-only is all any of this needs. */
export type ReadonlyURLSearchParameters = Pick<URLSearchParams, 'get'>;

/** Whether this page was reached by a Change link from the check page,
 * which is what decides where both Back and Continue go. */
export function isFromCheck(search: ReadonlyURLSearchParameters): boolean {
	return search.get(CHANGE_PARAMETER) === CHANGE_VALUE;
}

/** The name question's two optional boxes, which an "Add" on her record
 * can open the question at. */
export const FAMILY_NAME_ID = 'details-family-name';
export const PREFERRED_NAME_ID = 'details-preferred-name';

/** Whether this page was reached by a Change on her record (#2048),
 * which makes Back go to the record and Continue save. */
export function isFromRecord(search: ReadonlyURLSearchParameters): boolean {
	return search.get(CHANGE_PARAMETER) === RECORD_VALUE;
}

/**
 * The check page, or wherever the reader would otherwise have gone.
 *
 * One function for both directions rather than a `continueHref` and a
 * `backHref` with identical bodies (a review of #466 caught the pair):
 * on a Change round trip the reader came from the check page and is
 * going back to it, so BOTH ends of the page point there, and the only
 * thing that differs is the `otherwise` each caller passes.
 */
export function checkOr(
	search: ReadonlyURLSearchParameters,
	basePath: string,
	otherwise: string
): string {
	return isFromCheck(search) ? `${basePath}/check` : otherwise;
}
