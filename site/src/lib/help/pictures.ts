import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { PictureFacts } from './section.js';

/**
 * The facts of every picture in `folder`, by `<page>/<name>`. A picture
 * without its facts, or facts without a picture, is left out, so the checks
 * call it missing.
 */
export function readPictures(folder: string): Record<string, PictureFacts> {
	if (!existsSync(folder)) return {};
	const files = readdirSync(folder, { recursive: true, encoding: 'utf8' });
	const facts = files
		.filter((file) => file.endsWith('.webp') && files.includes(file.replace(/webp$/, 'json')))
		.map((file) => {
			const name = file.replace(/\.webp$/, '');
			return [name, JSON.parse(readFileSync(path.join(folder, `${name}.json`), 'utf8')) as PictureFacts] as const;
		});
	return Object.fromEntries(facts);
}
