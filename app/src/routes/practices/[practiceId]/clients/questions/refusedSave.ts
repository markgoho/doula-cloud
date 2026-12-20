import { isFormErrors, RefusalError } from '#lib/formErrors.js';
import { isOffline } from '#lib/readWords.js';
import type { RefusalMapper } from '#lib/formSubmission.svelte.js';

const NOUNS: Record<string, string> = {
	name: 'name',
	'date-of-birth': 'date of birth',
	email: 'email address',
	phone: 'phone number',
	address: 'address'
};

function isRawBody(message: string): boolean {
	return message.startsWith('{') || message.startsWith('[') || message.trim() === '';
}

/**
 * What a refused save of one question says: a sentence the BFF wrote for a
 * person when it refused, otherwise what to do, on the field where the
 * fault is a field's (T10). Never the response body.
 */
export function refusedSave(slug: string, fieldId?: string): RefusalMapper {
	const noun = NOUNS[slug] ?? 'answers';
	return (refusal) => {
		if (isFormErrors(refusal)) return refusal;
		const fallback = isOffline(refusal)
			? `We could not save the ${noun}. Check your connection, then press Save again.`
			: `We could not save the ${noun}. Try again.`;
		const message =
			refusal instanceof RefusalError &&
			refusal.status !== undefined &&
			refusal.status < 500 &&
			!isRawBody(refusal.message)
				? refusal.message
				: fallback;
		return [{ message, targetId: fieldId }];
	};
}
