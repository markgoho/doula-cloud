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
 * the compiler cannot see, so a new one fails here. Each app's `bffRoute.ts`
 * is the one place a path is made from a route's own text. #3854 widened the
 * sweep to `app/e2e` (which goes through `bffUrl.ts`), `ops/src` and `ops/e2e`,
 * and #4108 to `app/scripts`.
 */

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

const OWNERS = new Set(['app/src/lib/bffRoute.ts', 'ops/src/lib/bffRoute.ts']);

const TREES = [
	{ tree: 'app/src', files: globFiles('app/src/**/*.{ts,svelte}', { cwd: repoRoot }), atLeast: 500 },
	{ tree: 'app/e2e', files: globFiles('app/e2e/**/*.ts', { cwd: repoRoot }), atLeast: 60 },
	{ tree: 'app/scripts', files: globFiles('app/scripts/**/*.ts', { cwd: repoRoot }), atLeast: 10 },
	{ tree: 'ops/src', files: globFiles('ops/src/**/*.{ts,svelte}', { cwd: repoRoot }), atLeast: 50 },
	{ tree: 'ops/e2e', files: globFiles('ops/e2e/**/*.ts', { cwd: repoRoot }), atLeast: 10 }
].map(({ tree, files, atLeast }) => ({
	tree,
	atLeast,
	files: files.filter(
		(file) =>
			!OWNERS.has(file) &&
			!file.endsWith('.generated.ts') &&
			!/\.(?:spec|fixture)\.ts$/.test(file) &&
			!file.startsWith('app/src/testing/')
	)
}));

/*
 * Paths no route table holds: the sandbox mailbox's own (`app/e2e/mailbox.ts`)
 * and the seam only the e2e stack mounts (`app/e2e/clearinghouse.ts`).
 */
const NOT_THE_BFF = ['messages', 'clock', 'delivery-event', 'e2e/clearinghouse'];

const HAND_BUILT = new RegExp(String.raw`(?:['"\`]|\})\**/api/(?!(?:${NOT_THE_BFF.join('|')})['"\`?])`);

function withoutComments(source: string): string {
	return source
		.replaceAll(/\/\*[\s\S]*?\*\//g, '')
		.replaceAll(/<!--[\s\S]*?-->/g, '')
		.replaceAll(/^\s*\/\/.*$/gm, '')
		.replaceAll(/\s\/\/.*$/gm, '');
}

/*
 * `url.pathname.startsWith('/api/')` asks whether a request already made went
 * to the BFF. It names no route, so nothing in it can go stale; a longer
 * prefix names one and is still reported.
 */
function withoutBffTests(source: string): string {
	return source.replaceAll(/\.startsWith\((['"`])\/api\/\1\)/g, '');
}

function isHandBuilt(source: string): boolean {
	return HAND_BUILT.test(withoutBffTests(withoutComments(source)));
}

function sourceOf(file: string): string {
	return readFileSync(path.join(repoRoot, file), 'utf8');
}

describe('a BFF path is made from its route', () => {
	it.each(TREES)('reads the whole $tree tree', ({ files, atLeast }) => {
		expect(files.length).toBeGreaterThan(atLeast);
	});

	it.each(TREES)('writes no `/api/` path by hand in $tree', ({ files }) => {
		const offenders = files.filter((file) => isHandBuilt(sourceOf(file)));

		expect(offenders).toEqual([]);
	});

	it('exempts only paths no route table holds', () => {
		const tables = ['app/src/lib/bff.generated.ts', 'ops/src/lib/bff.generated.ts'].map((file) => sourceOf(file));

		expect(NOT_THE_BFF.filter((name) => tables.some((table) => table.includes(` /api/${name}'`)))).toEqual([]);
	});

	it.each([
		"'/api/x'",
		"'/api/practices'",
		'`${API_URL}/api/x`',
		'`**/api/practices/${id}/session`',
		"'/api/' + name",
		"url.pathname.startsWith('/api/practices')",
		"path.startsWith('/api/') ? path : '/api/x'"
	])('catches %s', (source) => {
		expect(isHandBuilt(source)).toBe(true);
	});

	it.each([
		"url.pathname.startsWith('/api/')",
		"bffPath('GET /api/practices/{practiceId}/staff', { practiceId })",
		String.raw`/\/api\/practices\/[^/]+\/clients\/list$/.test(path)`,
		'`Every non-GET to /api/ was aborted`',
		"// '/api/practices'",
		"new URL('../../api/internal/payerrates/rates.json', import.meta.url)"
	])('allows %s', (source) => {
		expect(isHandBuilt(source)).toBe(false);
	});
});
