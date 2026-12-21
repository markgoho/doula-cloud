import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { globFiles } from './globFiles';

/*
 * #3840: a fetch to the BFF names its route (`routeRequest`, `routePath`), so
 * its path, its verb and the type it reads cannot name different routes, and a
 * route the BFF drops fails the type check. A string or template literal that
 * starts a path with `/api/`, or joins one after a base address, is a route
 * the compiler cannot see, so a new one fails here. `bffRoute.ts` is the one
 * place a path is made from a route's own text.
 */

const sourceRoot = fileURLToPath(new URL('../', import.meta.url));
const OWNER = 'lib/bffRoute.ts';

const files = globFiles('**/*.{ts,svelte}', { cwd: sourceRoot }).filter(
	(file) =>
		file !== OWNER &&
		!file.endsWith('.generated.ts') &&
		!/\.(?:spec|fixture)\.ts$/.test(file) &&
		!file.startsWith('testing/')
);

const HAND_BUILT = /(?:['"`]|\})\/api\//;

function withoutComments(source: string): string {
	return source
		.replaceAll(/\/\*[\s\S]*?\*\//g, '')
		.replaceAll(/<!--[\s\S]*?-->/g, '')
		.replaceAll(/^\s*\/\/.*$/gm, '')
		.replaceAll(/\s\/\/.*$/gm, '');
}

function sourceOf(file: string): string {
	return readFileSync(path.join(sourceRoot, file), 'utf8');
}

describe('a BFF path is made from its route', () => {
	it('reads the whole source tree', () => {
		expect(files.length).toBeGreaterThan(500);
	});

	it('writes no `/api/` path by hand', () => {
		const offenders = files.filter((file) => HAND_BUILT.test(withoutComments(sourceOf(file))));

		expect(offenders).toEqual([]);
	});
});
