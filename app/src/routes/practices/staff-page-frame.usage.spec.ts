import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defined } from '#testing/defined.js';
import { describe, expect, it } from 'vitest';

const practicesRoot = fileURLToPath(new URL('.', import.meta.url));

function svelteFilesUnder(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) return svelteFilesUnder(entryPath);
		return entry.name.endsWith('.svelte') ? [entryPath] : [];
	});
}

const route = (file: string) => file.slice(practicesRoot.length);


/*
 * #3617: a Practice's own questions. The list is drawn by the +layout.svelte
 * named here, with FormPage, and stays drawn while a question opens in a
 * Drawer over it; the page at the list's address writes only its title, and
 * a question's page only its Drawer. So the Template these pages stand in
 * is their layout's, and that is what is checked for them.
 */
const DRAWN_OVER_THEIR_LIST = new Map<string, string>([
	['[practiceId]/settings/client-fields/+page.svelte', '[practiceId]/settings/client-fields/+layout.svelte'],
	['[practiceId]/settings/client-fields/[questionId]/+page.svelte', '[practiceId]/settings/client-fields/+layout.svelte'],
	['[practiceId]/settings/plan-templates/+page.svelte', '[practiceId]/settings/plan-templates/+layout.svelte'],
	[
		'[practiceId]/settings/plan-templates/[planType]/[questionId]/+page.svelte',
		'[practiceId]/settings/plan-templates/+layout.svelte'
	]
]);

const TEMPLATE_IMPORT = /from '#lib\/components\/templates\/[A-Za-z]+\.svelte'/;
const LOCAL_COMPONENT_IMPORT = /from '(\.{1,2}\/[^']+\.svelte)'/g;
const FRAME = /<(center-l|container-l)\b/;

function isTemplateRendered(file: string, seen = new Set<string>()): boolean {
	if (seen.has(file)) return false;
	seen.add(file);
	const source = readFileSync(file, 'utf8');
	if (TEMPLATE_IMPORT.test(source)) return true;
	return source
		.matchAll(LOCAL_COMPONENT_IMPORT)
		.map(([, specifier]) => path.resolve(path.dirname(file), defined(specifier)))
		.some(
			(imported) => existsSync(imported) && isTemplateRendered(imported, seen)
		);
}

const files = svelteFilesUnder(practicesRoot).map((file) => ({
	file,
	route: route(file),
	source: readFileSync(file, 'utf8'),
}));
const pages = files.filter(
	({ file }) => path.basename(file) === '+page.svelte'
);

/*
 * #2701: a Staff page takes its frame from its Template, and every Staff
 * page starts at the page gutter: the Staff shell holds the capped
 * Templates' columns to it (ADR-0018's later 2026-11-07 amendment).
 * Nothing under practices/ draws a frame of its own, so a new Staff page
 * takes that edge by choosing a Template and has no other way to choose
 * one.
 */
describe('Staff pages leave the page frame to a Template', () => {
	it('finds the Staff pages', () => {
		expect(pages.length).toBeGreaterThan(0);
	});

	it.each(pages)(
		'$route renders a Template, itself or through a local component',
		({ file, route: name }) => {
			const layout = DRAWN_OVER_THEIR_LIST.get(name);
			expect(isTemplateRendered(layout === undefined ? file : path.join(practicesRoot, layout))).toBe(true);
		}
	);

	it.each([...DRAWN_OVER_THEIR_LIST])('%s is still a page, under a list that renders a Template', (name, layout) => {
		expect(pages.some((entry) => entry.route === name)).toBe(true);
		expect(path.basename(layout)).toBe('+layout.svelte');
	});

	it.each(files)('$route hand-writes no page frame', ({ source }) => {
		expect(source).not.toMatch(FRAME);
	});
});
