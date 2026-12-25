import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * The Facts file (`docs/copy/qa-facts.md`, #4569, ADR-0085) is the Q&A's
 * whole idea of what DoulaCloud does, so each fact names the file on trunk
 * it was checked against, and the build fails when a fact has no source or
 * its source is gone.
 *
 * Named in `.github/workflows/ci.yml`'s `docs` job, which runs for every
 * pull request: the one that breaks a fact is as likely to delete a Go file
 * as to edit the document, and the `app` job skips a docs-only change.
 */
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FACTS = 'docs/copy/qa-facts.md';

const SECTIONS = [
	'What DoulaCloud is',
	'Who builds it',
	'What it does today',
	'What it does not do today, and what it does instead',
	'What is intended',
	'Price',
	'Beta',
	'Where to ask'
];

const FACT = /^- (?:(?!<!--).)+ <!-- source: (.+) -->$/;
const COMMENT = /<!--[\s\S]*?-->/g;

function isFile(source: string): boolean {
	return statSync(path.join(REPO_ROOT, source), { throwIfNoEntry: false })?.isFile() ?? false;
}

/*
 * Every line that is not a heading, a blank or a comment standing on its own
 * has to be a fact, so a sentence written as a paragraph is found too: a
 * model reads it like any other line.
 */
function factProblems(text: string, isKnown: (source: string) => boolean): string[] {
	const problems: string[] = [];
	const lines = text
		.replaceAll(COMMENT, (comment, at: number) =>
			at === 0 || text[at - 1] === '\n' ? comment.replaceAll(/[^\n]/g, '') : comment
		)
		.split('\n');
	for (const [index, line] of lines.entries()) {
		if (line.trim() === '' || /^#{1,3} /.test(line)) continue;
		const sources = FACT.exec(line)?.[1];
		if (sources === undefined) {
			problems.push(`${FACTS}:${index + 1} names no source: ${line}`);
			continue;
		}
		for (const source of sources.split(', ')) {
			if (source.startsWith('docs/copy/')) problems.push(`${FACTS}:${index + 1} names another copy document: ${source}`);
			else if (!isKnown(source)) problems.push(`${FACTS}:${index + 1} names a source that is not a file on trunk: ${source}`);
		}
	}
	return problems;
}

function isThere(source: string): boolean {
	return source === 'api/here.go' || source === 'app/[id]/+page.svelte';
}

describe('factProblems', () => {
	it('passes a fact whose every source is there, a heading, and a comment on its own', () => {
		expect(
			factProblems(
				'# Title\n\n<!-- a note\nover two lines -->\n\n## Section\n\n- A fact. <!-- source: api/here.go, app/[id]/+page.svelte -->\n',
				isThere
			)
		).toEqual([]);
	});

	it.each([
		['a fact with no comment', '- A fact.'],
		['a fact whose comment names no source', '- A fact. <!-- checked by hand -->'],
		['a fact with an empty source', '- A fact. <!-- source: -->'],
		['a sentence that is not a list item', 'A sentence.']
	])('finds %s', (_, line) => {
		expect(factProblems(`## Section\n\n${line}\n`, isThere)).toEqual([`${FACTS}:3 names no source: ${line}`]);
	});

	it('finds a source that is gone, beside one that is there', () => {
		expect(factProblems('<!-- a\nnote -->\n- A fact. <!-- source: api/here.go, api/gone.go -->', isThere)).toEqual([
			`${FACTS}:3 names a source that is not a file on trunk: api/gone.go`
		]);
	});

	it('finds another copy document given as the source', () => {
		expect(factProblems('- A fact. <!-- source: docs/copy/home-page.md -->', () => true)).toEqual([
			`${FACTS}:1 names another copy document: docs/copy/home-page.md`
		]);
	});
});

describe('isFile', () => {
	it('takes a file, and neither a directory nor a path that is not there', () => {
		expect([FACTS, 'docs/copy', 'docs/copy/gone.md'].map((source) => isFile(source))).toEqual([true, false, false]);
	});
});

describe('docs/copy/qa-facts.md', () => {
	const text = readFileSync(path.join(REPO_ROOT, FACTS), 'utf8');

	it('has a source on trunk for every fact', () => {
		expect(factProblems(text, isFile)).toEqual([]);
	});

	it('has its eight sections, in order', () => {
		expect(text.matchAll(/^## (.+)$/gm).map(([, heading]) => heading).toArray()).toEqual(SECTIONS);
	});
});
