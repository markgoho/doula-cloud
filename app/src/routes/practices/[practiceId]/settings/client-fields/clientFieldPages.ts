/**
 * What the Practice questions list and its question drawers share (#2193).
 */
import { resolve } from '$app/paths';

/**
 * What a save says on the list: a short status (#3617, Voice rule 10). What
 * a save reaches, and what an archive keeps, the form and its confirmation
 * say before the press.
 */
export const clientFieldsSavedMessage = 'Practice questions saved';

export function clientFieldsArchivedMessage(question: string): string {
	return `"${question}" archived`;
}

export function clientFieldsHref(practiceId: string): string {
	return resolve('/practices/[practiceId]/settings/client-fields', { practiceId });
}
