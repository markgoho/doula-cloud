/**
 * What intake's two pages share and neither owns (#466, #1611, #3618).
 *
 * Intake for a new Client is the add form (name, email address, phone
 * number) and a save that opens the Start work form. The duplicate page
 * is the only other page, reached when the save finds a match. The other
 * details are added later from her record (#1610).
 */

import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { apiFetchWithSession } from '#lib/api.js';
import { createClient } from '#lib/client.js';
import { saveDraftSoon, stopSavingDraft } from '#lib/clientDrafts.js';
import { EMAIL_REFUSAL, PHONE_REFUSAL, isReadableEmail, isReadablePhone } from '#lib/contactDetails.js';
import { linkConsultationRequest } from '#lib/consultationRequest.js';
import type { JourneyStep } from '#lib/components/organisms/StepRail.types.js';
import { errorsFromCause, type FormError } from '#lib/formErrors.js';
import { intakeDraft } from '#lib/intakeDraft.svelte.js';
import { clientSavedMessage, originQuery, type IntakeOrigin } from '#lib/intakeJourney.js';
import { gotoWithOutcome } from '#lib/outcome.js';
import { PRACTICE_SESSION_DEPENDENCY } from '#lib/practiceSession.js';

/**
Names the journey a question page is in.
*/
export const JOURNEY = 'Adding a Client';

/**
The controls in the add form a refusal can point at.
*/
export const GIVEN_NAME_ID = 'intake-given-name';
export const EMAIL_ID = 'intake-email';
export const PHONE_ID = 'intake-phone';

/**
 * The BFF's own field names (`client.Record`'s json tags) mapped onto
 * the add form's controls (#488, #3618).
 */
export const INTAKE_FIELD_IDS: Record<string, string> = {
	givenName: GIVEN_NAME_ID,
	email: EMAIL_ID,
	phone: PHONE_ID
};

/**
 * ADR-0017's one requirement, asked before the save.
 *
 * A Client record needs a given name and nothing else, and
 * `CreateHandler` refuses without one -- so asking here is the
 * difference between a message beside the field and a message from the
 * server.
 */
export function givenNameRefusal(): FormError[] {
	if (intakeDraft.hasGivenName) return [];
	return [{ message: "Enter the Client's given name", targetId: GIVEN_NAME_ID }];
}

/**
 * The email address and phone number, when typed, asked for their format
 * before the save (#3618), the rule the BFF's save applies. A Client added
 * from a Consultation Request keeps the request's own, which the page does
 * not show as fields, so nothing is asked of them.
 */
export function contactRefusals(): FormError[] {
	if (intakeDraft.requestId) return [];
	const { email, phone } = intakeDraft.answers;
	const errors: FormError[] = [];
	if (email.trim() !== '' && !isReadableEmail(email.trim())) {
		errors.push({ message: EMAIL_REFUSAL, targetId: EMAIL_ID });
	}
	if (phone.trim() !== '' && !isReadablePhone(phone)) {
		errors.push({ message: PHONE_REFUSAL, targetId: PHONE_ID });
	}
	return errors;
}

export function basePath(practiceId: string): string {
	return resolve('/practices/[practiceId]/clients/new', { practiceId });
}

/**
 * Intake as the journey `QuestionPage` is given: one step. The Template
 * draws no rail for it (#1611), so no page says "Step 1 of 1".
 */
export function intakeSteps(practiceId: string): JourneyStep[] {
	return [{ label: 'Name', href: `${basePath(practiceId)}/name`, status: 'current' }];
}

/**
 * The link that opens the add form, naming the screen it is on so Back
 * returns there: the overview, the Clients list, and under Save on the
 * Contract Template and Client Fields (#2194).
 */
export function startHref(practiceId: string, origin: IntakeOrigin): string {
	return `${basePath(practiceId)}?${originQuery(origin)}`;
}

/**
 * Where the add form's Back goes: the screen that opened it (#1609), and
 * the Clients list when the origin is not known.
 */
export function exitHref(practiceId: string, origin: IntakeOrigin | undefined): string {
	switch (origin) {
		case 'overview': {
			return resolve('/practices/[practiceId]', { practiceId });
		}
		case 'contract-template': {
			return resolve('/practices/[practiceId]/settings/contract-template', { practiceId });
		}
		case 'client-fields': {
			return resolve('/practices/[practiceId]/settings/client-fields', { practiceId });
		}
		default: {
			return resolve('/practices/[practiceId]/clients', { practiceId });
		}
	}
}

/**
 * Where the name question's Back goes when intake was opened from a
 * Consultation Request (#3177): the request.
 */
export function requestHref(practiceId: string, requestId: string): string {
	return resolve('/practices/[practiceId]/consultation-requests/[requestId]', { practiceId, requestId });
}

/**
Where Cancel goes: the screen or the request that opened intake. The draft is
kept, on the Clients list.
*/
export function leaveHref(practiceId: string): string {
	return intakeDraft.requestId ? requestHref(practiceId, intakeDraft.requestId) : exitHref(practiceId, intakeDraft.origin);
}

/**
 * Marks the Consultation Request intake came from as added to a Client
 * already on file (#3177). Nothing when intake did not come from one.
 */
export async function linkIntakeRequest(practiceId: string, clientId: string): Promise<void> {
	if (intakeDraft.requestId) {
		await linkConsultationRequest(apiFetchWithSession, practiceId, intakeDraft.requestId, clientId);
	}
}

export function detailHref(practiceId: string, clientId: string): string {
	return resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId });
}

/**
 * Where a saved new Client goes next: the Start work form (#1611). The
 * save starts nothing (ADR-0017), so the form is the next act of the
 * same flow, and its second action goes to her record instead.
 */
export function startWorkHref(practiceId: string, clientId: string): string {
	return resolve('/practices/[practiceId]/clients/[clientId]/engagement-requests/new', {
		practiceId,
		clientId
	});
}

/**
 * Saves the new Client and opens the Start work form (#1611), which says
 * the Client is saved (#1710).
 *
 * ADR-0017 makes the save free: only a given name is required. The email
 * address and phone number in the draft are saved with the name, so the
 * collision check has those keys too.
 *
 * A refused save with matches is not a failure -- it is the duplicate
 * check, which is a page of its own -- so it navigates there rather than
 * returning an error. Returns the errors to show when the save genuinely
 * could not happen, and undefined when the reader has been sent
 * somewhere.
 */
export async function saveIntake(
	practiceId: string,
	shouldOverride: boolean,
	fieldIds: Record<string, string> = {}
): Promise<FormError[] | undefined> {
	try {
		await stopSavingDraft();
		const result = await createClient(apiFetchWithSession, practiceId, intakeDraft.answers, shouldOverride, {
			consultationRequestId: intakeDraft.requestId,
			draftId: intakeDraft.id
		});
		if (result.conflict) {
			saveDraftSoon();
			intakeDraft.matches = result.matches;
			await goto(`${basePath(practiceId)}/duplicate`);
			return undefined;
		}
		const clientId = result.record.id;
		const message = clientSavedMessage(intakeDraft.answers);
		intakeDraft.clear();
		// The Practice session is read again on the way (#2183): with its
		// first Client, the top bar offers the sections that waited for one.
		await gotoWithOutcome(startWorkHref(practiceId, clientId), message, { invalidate: [PRACTICE_SESSION_DEPENDENCY] });
		return undefined;
	} catch (error) {
		saveDraftSoon();
		// A server refusal that names fields becomes one entry each
		// (#488), each pointed at the control the caller says holds it.
		// The duplicate page has no name field and passes nothing, so
		// there the entries stay plain text: GOV.UK renders an entry with
		// nowhere useful to send the reader as text rather than as a link
		// that goes nowhere.
		return errorsFromCause(error, fieldIds);
	}
}
