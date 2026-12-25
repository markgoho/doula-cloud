import { error } from '@sveltejs/kit';
import { readFileSync } from 'node:fs';
import { help, PICTURES_FOLDER } from '#lib/help/written.js';
import type { EntryGenerator, RequestHandler } from './$types';

/**
 * Help's pictures, read where they are kept. An import would put them in the
 * build's assets while Help is still closed.
 */
export { HELP_IS_SHOWN as prerender } from '#lib/help/shown.js';

export const entries: EntryGenerator = () => Object.keys(help.pictures).map((name) => ({ file: `${name}.webp` }));

export const GET: RequestHandler = ({ params }) => {
	const name = params.file.replace(/\.webp$/, '');
	if (help.pictures[name] === undefined) error(404, 'No picture there');
	return new Response(new Uint8Array(readFileSync(`${PICTURES_FOLDER}/${name}.webp`)), { headers: { 'content-type': 'image/webp' } });
};
