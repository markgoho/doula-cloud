import { error } from '@sveltejs/kit';
import { readFileSync } from 'node:fs';
import { help, PICTURES_FOLDER } from '#lib/help/written.js';
import type { EntryGenerator, RequestHandler } from './$types';

// Help's pictures, at an address that stays the same when a picture is retaken.

// A +server.ts takes no page options from a layout, and without this a build has no pictures.
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- `prerender` is SvelteKit's mandated export name for this config
export const prerender = true;

export const entries: EntryGenerator = () => Object.keys(help.pictures).map((name) => ({ file: `${name}.webp` }));

export const GET: RequestHandler = ({ params }) => {
	const name = params.file.replace(/\.webp$/, '');
	if (help.pictures[name] === undefined) error(404, 'No picture there');
	return new Response(new Uint8Array(readFileSync(`${PICTURES_FOLDER}/${name}.webp`)), { headers: { 'content-type': 'image/webp' } });
};
