import { error } from '@sveltejs/kit';
import type { HelpPage } from './pages.js';
import { pages } from './written.js';

export function pageAt(path: string): { page: HelpPage } {
	const page = pages.find((each) => each.path === path);
	if (page === undefined) error(404, 'No Help page there');
	return { page };
}

/**
 * What comes after /help/ in every address that has `depth` steps there.
 */
export function entriesOf(depth: number): string[][] {
	return pages.map(({ path }) => path.split('/').slice(2)).filter((steps) => steps.length === depth);
}
