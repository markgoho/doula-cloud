import { error } from '@sveltejs/kit';
import { requestLinks } from '#lib/server/requestLinks.js';
import type { EntryGenerator, PageServerLoad } from './$types';

// One prerendered page per Practice whose link is on, and no others. A
// Practice that turned it off, or is in her deletion window, has no file
// at the next build and so no page (#3178).
export const entries: EntryGenerator = () => requestLinks.map(({ slug }) => ({ slug }));

export const load: PageServerLoad = ({ params }) => {
	const link = requestLinks.find(({ slug }) => slug === params.slug);
	// The prerenderer only asks for the slugs entries() named, so this is
	// reached only by a dev server asked for a link that was never synced.
	if (!link) error(404);
	return { link };
};
