import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { globFiles } from '#lib/globFiles.js';

/*
 * Every dropdown in the app, ops and the site is the shared `Select` (the
 * styled list), never a bare `<select>`: a plain one draws the browser's own
 * popup in the middle of a designed page (#3617). `Select.svelte` is the one
 * place the element is written.
 */

const ROOTS = ['../../../', '../../../../../ops/src/', '../../../../../site/src/'].map(
	(relative) => new URL(relative, import.meta.url).pathname
);
const SELECT_ATOM = 'lib/components/atoms/Select.svelte';

const WITHOUT_COMMENTS = [/<!--[\s\S]*?-->/g, /\/\*[\s\S]*?\*\//g, /(^|\s)\/\/.*$/gm] as const;

function withoutComments(source: string): string {
	let text = source;
	for (const pattern of WITHOUT_COMMENTS) text = text.replace(pattern, '$1');
	return text;
}

function hasBareSelect(source: string): boolean {
	return /<select[\s>]/.test(withoutComments(source));
}

function sources(): { file: string; source: string }[] {
	return ROOTS.flatMap((root) =>
		globFiles('**/*.{svelte,ts,js,html}', { cwd: root })
			.filter((file) => !file.endsWith('.spec.ts') && !file.includes('node_modules'))
			.filter((file) => !(file === SELECT_ATOM && root === ROOTS[0]))
			.map((file) => ({ file: path.join(root, file), source: readFileSync(path.join(root, file), 'utf8') }))
	);
}

describe('every dropdown in app, ops and site', () => {
	const files = sources();

	it('finds the files there are', () => {
		expect(files.length).toBeGreaterThan(100);
	});

	it('is the shared Select, never a bare <select>', () => {
		const offenders = files.filter(({ source }) => hasBareSelect(source)).map(({ file }) => file);
		expect(offenders, 'use #lib/components/atoms/Select.svelte').toEqual([]);
	});
});

describe('the shapes it refuses', () => {
	it('refuses a bare select, with attributes or without', () => {
		expect(hasBareSelect('<select bind:value={x}><option>a</option></select>')).toBe(true);
		expect(hasBareSelect('<select>\n</select>')).toBe(true);
	});

	it('lets a comment name the element', () => {
		expect(hasBareSelect('<!-- a native <select> over seven options -->')).toBe(false);
		expect(hasBareSelect('/* A <select> here */ const a = 1;')).toBe(false);
		expect(hasBareSelect('// the <select> speaks\nconst a = 1;')).toBe(false);
	});

	it('lets a component whose name starts with select stand', () => {
		expect(hasBareSelect('<Select options={[]} />')).toBe(false);
		expect(hasBareSelect('<selected.component />')).toBe(false);
	});
});
