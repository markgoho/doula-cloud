import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { defined } from '#testing/defined.js';

const appSource = fileURLToPath(new URL('..', import.meta.url));
const opsSource = path.resolve(appSource, '../../ops/src');

function filesUnder(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) return filesUnder(entryPath);
		return /\.(svelte|css)$/.test(entry.name) ? [entryPath] : [];
	});
}

/*
 * `center-l` is the one primitive that centers: it writes `margin-inline:
 * auto` itself, which is why it is the only file allowed to.
 */
const PRIMITIVE_DEFINITION = path.join(appSource, 'lib', 'styles', 'primitives.css');

const sources = [...filesUnder(appSource), ...filesUnder(opsSource)]
	.filter((file) => file !== PRIMITIVE_DEFINITION)
	.map((file) => ({
		file: path.relative(path.resolve(appSource, '../..'), file),
		lines: readFileSync(file, 'utf8')
			.replaceAll(/\/\*[\s\S]*?\*\//g, (comment) => comment.replaceAll(/[^\n]/g, ' '))
			.replaceAll(/<!--[\s\S]*?-->/g, (comment) => comment.replaceAll(/[^\n]/g, ' '))
			.split('\n'),
		raw: readFileSync(file, 'utf8')
	}));

const CENTERING = /margin(-inline)?\s*:\s*(0\s+)?auto\b|margin-inline\s*:\s*var\(--page-column/;
const CAPPED_CENTER_L = /<center-l\s+max="(?!none")/;

/*
 * #3440: every page starts at the left edge, the Staff app's edge and the
 * portal's. A page-level frame never centers its column in the room past
 * its cap. A deliberate exception (a centered dialog, an empty-state icon)
 * carries `centering:ignore: <reason>` on its line, beside what is centered.
 */
describe('no page frame centers its column in the window', () => {
	it('finds the sources', () => {
		expect(sources.length).toBeGreaterThan(100);
	});

	it('writes no margin that centers a block', () => {
		const offenders = sources.flatMap(({ file, lines, raw }) => {
			const rawLines = raw.split('\n');
			return lines.flatMap((line, index) =>
				CENTERING.test(line) && !defined(rawLines[index]).includes('centering:ignore:')
					? [`${file}:${index + 1}: ${line.trim()}`]
					: []
			);
		});
		expect(offenders).toEqual([]);
	});

	it('gives a capped center-l frame its own start-aligned margin', () => {
		const offenders = sources
			.filter(({ raw }) => CAPPED_CENTER_L.test(raw))
			.filter(({ raw }) => !/center-l\s*\{[^}]*margin-inline:\s*0\s*;/.test(raw))
			.map(({ file }) => file);
		expect(offenders).toEqual([]);
	});
});
