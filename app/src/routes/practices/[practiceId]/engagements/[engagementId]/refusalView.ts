import { CONNECTION_PROBLEM, errorsFromCause, RefusalError, refusalError, type FormError } from '#lib/formErrors.js';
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
	const first = order[0];
	const errors =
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
