import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { globFiles } from './globFiles';

/*
 * #4033's gate. `dayIn` in zonedTime.ts is the one function for the day an
 * instant falls on in a zone. Three versions of it had grown, and one screen
 * cut the day off the instant's own text, which is the day in UTC.
 *
 * This fails the build on the shapes a copy takes: a locale that prints
 * YYYY-MM-DD, a day cut from `toISOString()` of an instant, a day cut from a
 * field named `...At`, and a day assembled from the browser's own getters.
 * Cutting a day from `new Date(Date.UTC(...))` is calendar arithmetic and
 * passes. A deliberate exception takes `dayin:ignore` and the reason on the
 * line.
 */
const IGNORE_MARKER = 'dayin:ignore';
const OWNER = 'src/lib/zonedTime.ts';
const COPIES = [
	/['"`](?:en-CA|sv-SE|lt-LT)['"`]/,
	/(?:new Date\((?!Date\.UTC)(?:[^()]|\([^()]*\))*\)|\bnow)\.toISOString\(\)\.(?:slice|substring|split)\(/,
	/At\??\.(?:(?:slice|substring)\(0, ?10\)|split\(['"`]T['"`]\))/,
	/\.getMonth\(\) ?\+ ?1/
];

const appRoot = fileURLToPath(new URL('../../', import.meta.url));

function findCopies(file: string, source: string): string[] {
	return source
		.split('\n')
		.flatMap((text, index) =>
			!text.includes(IGNORE_MARKER) && COPIES.some((copy) => copy.test(text)) ? [`${file}:${index + 1}`] : []
		);
}

const sourceFiles = globFiles('src/**/*.{svelte,ts,js}', { cwd: appRoot }).filter(
	(file) => file !== OWNER && !/(?:\.(?:test|spec)\.[jt]s|\.fixture\.ts)$/.test(file)
);

const found = sourceFiles.flatMap((file) => findCopies(file, readFileSync(path.join(appRoot, file), 'utf8')));

describe('the day an instant falls on comes from dayIn (#4033)', () => {
	it('reads the tree, without the owner', () => {
		expect(sourceFiles).toContain('src/lib/invoice.ts');
		expect(sourceFiles).not.toContain(OWNER);
	});

	it('finds each shape of a planted copy', () => {
		const planted = [
			"new Intl.DateTimeFormat('en-CA', { timeZone }).format(at)",
			'new Date().toISOString().slice(0, 10)',
			"new Date(Date.now()).toISOString().split('T')[0]",
			'now.toISOString().substring(0, 10)',
			'datetime: visit.scheduledAt.slice(0, 10)',
			"invoice.paidAt?.split('T')[0]",
			'`${d.getFullYear()}-${d.getMonth() + 1}`'
		];
		expect(findCopies('a.ts', planted.join('\n'))).toEqual(planted.map((_, index) => `a.ts:${index + 1}`));
	});

	it('leaves calendar arithmetic and a marked line', () => {
		const allowed = [
			'new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10)',
			'date.toISOString().slice(0, 10)',
			'to.slice(0, 4)',
			`new Date().toISOString().slice(0, 10) // ${IGNORE_MARKER}: a UTC stamp`
		];
		expect(findCopies('a.ts', allowed.join('\n'))).toEqual([]);
	});

	it('finds no copy', () => {
		expect(found, 'use dayIn from zonedTime.ts, or put dayin:ignore and a reason on the line').toEqual([]);
	});
});
