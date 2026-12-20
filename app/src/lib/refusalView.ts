import { CONNECTION_PROBLEM, errorsFromCause, isFormErrors, RefusalError, refusalError, type FormError } from '#lib/formErrors.js';
import type { Fetcher } from '#lib/fetcher.js';

export interface RefusalView {
	/**
	The BFF's own words for a 403: drawn as a focused error `Notice`, never in the summary.
	*/
	forbidden?: string;
	errors: FormError[];
}

/**
 * What a refused save shows (design call item 18). A 403 is one `Notice`; a 400
 * naming fields is one summary line each, in the order the form asks them, each
 * aimed at its control; a refusal naming none is the BFF's own message aimed at
 * the form's first control. `fieldIds` maps the BFF's `details` keys to control
 * ids and its order is the form's order.
 */
export function refusalView(cause: unknown, fieldIds: Record<string, string>): RefusalView {
	if (cause instanceof RefusalError && cause.status === 403) return { forbidden: cause.message, errors: [] };
	const order = Object.values(fieldIds);
	const first = order.at(0);
	const errors: FormError[] =
		cause instanceof TypeError
			? [{ message: CONNECTION_PROBLEM }]
			: errorsFromCause(cause, fieldIds);
	return {
		errors: errors
			.map((entry) => ({ ...entry, targetId: entry.targetId ?? first }))
			.toSorted((a, b) => order.indexOf(a.targetId ?? '') - order.indexOf(b.targetId ?? ''))
	};
}

/**
 * Whether the BFF refused what was typed (a 400 or a 403, or any refusal
 * naming a field), so a form that checks the answers before sending goes
 * back to its questions rather than staying on the check step, where the
 * field a refusal names is not drawn.
 */
export function isRefusedAnswer(cause: unknown): boolean {
	return cause instanceof RefusalError && (cause.status === 400 || cause.status === 403 || cause.details !== undefined);
}

/**
 * `refusalView` as the mapper a `FormSubmission` runs: a list a submit
 * already built passes through, a 403 is handed to `setForbidden` for the
 * form's own error `Notice`, anything else is the summary's entries.
 */
export function refusedAs(
	fieldIds: Record<string, string>,
	setForbidden: (message: string) => void
): (cause: unknown) => FormError[] {
	return (cause) => {
		if (isFormErrors(cause)) return cause;
		const view = refusalView(cause, fieldIds);
		if (view.forbidden) setForbidden(view.forbidden);
		return view.errors;
	};
}

/**
 * `refusedAs` for a form with a check step: a refused answer sends the form
 * back to its questions (`backToForm`) with the field it names drawn; any
 * other refusal stays on the check step as the summary's untargeted entry.
 */
export function refusedBackToForm(
	fieldIds: Record<string, string>,
	setForbidden: (message: string) => void,
	backToForm: () => void
): (cause: unknown) => FormError[] {
	const refused = refusedAs(fieldIds, setForbidden);
	return (cause) => {
		const errors = refused(cause);
		if (isRefusedAnswer(cause)) {
			backToForm();
			return errors;
		}
		return errors.map(({ message }) => ({ message }));
	};
}

/**
 * The same fetcher, throwing a `RefusalError` for any refused response, so a
 * lib function that reads only the message still hands the pane the status
 * and the `details` it needs.
 */
export function refusingFetcher(fetcher: Fetcher): Fetcher {
	return async (path, init) => {
		const response = await fetcher(path, init);
		if (!response.ok) throw await refusalError(response);
		return response;
	};
}
