import { error } from '@sveltejs/kit';
import { requestLinks } from '#lib/server/requestLinks.js';
import type { EntryGenerator, PageServerLoad } from './$types';

// One page for each request page, so a request sent to a Practice is
// answered by that Practice's name (#3178).
export const entries: EntryGenerator = () => requestLinks.map(({ slug }) => ({ slug }));

export const load: PageServerLoad = ({ params }) => {
	const link = requestLinks.find(({ slug }) => slug === params.slug);
	if (!link) error(404);
	return { link };
};
