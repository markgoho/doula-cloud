import { apiBaseURL } from './api.js';
import { routePath } from './bffRoute.js';

/**
The address a person follows to download a Practice's data: a link, not a fetch, so the browser saves the file.
*/
export function practiceExportHref(practiceId: string): string {
	return `${apiBaseURL()}${routePath('GET /api/practices/{practiceId}/export', { practiceId })}`;
}
