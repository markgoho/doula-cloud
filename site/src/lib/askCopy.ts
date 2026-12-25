import { groupsOf } from '../../../app/src/lib/regexGroups.js';

/**
 * The Q&A's own words, read from docs/copy/ask-page.md, which is the one
 * place they are written (#4570): the page's lines, the fixed lines the BFF
 * shows, the questions to press, and the saved answers.
 *
 * No Svelte or Vite APIs here: site/scripts/writeAskSource.ts runs it under
 * Bun alone.
 */
export interface PressQuestion {
	name: string;
	// The page it stands on.
	page: string;
	question: string;
}

export interface SavedAnswer {
	name: string;
	question: string;
	answer: string;
	pages: { path: string; title: string }[];
}

export interface AskCopy {
	page: Record<string, string>;
	lines: Record<string, string>;
	questions: PressQuestion[];
	saved: SavedAnswer[];
}

const NAMED_ROW = /^\| `(?<name>[a-z]+(?:-[a-z]+)*)` \|(?<cells>.+)\|$/;

const PAGE_LINK = /\[(?<title>[^\]]+)\]\((?<path>\/[^)]*)\)/g;

interface Row {
	name: string;
	cells: string[];
}

function rowsUnder(markdown: string, heading: string, width: number): Row[] {
	const section = markdown.split(/^## /m).find((part) => part.startsWith(`${heading}\n`)) ?? '';
	const rows = section.split('\n').flatMap((line) => {
		const match = NAMED_ROW.exec(line);
		if (match === null) return [];
		const { name, cells } = groupsOf(match, 'name', 'cells');
		return [{ name, cells: cells.split('|').map((cell) => cell.trim()) }];
	});
	if (rows.length === 0) throw new Error(`The Q&A's copy has no rows under "${heading}".`);
	for (const row of rows) {
		if (row.cells.length !== width || row.cells.includes('')) throw new Error(`The Q&A's copy: "${row.name}" is not a whole row.`);
	}
	return rows;
}

export function parseAskCopy(markdown: string): AskCopy {
	const page = rowsUnder(markdown, 'The page', 1);
	const lines = rowsUnder(markdown, 'Fixed lines', 2);
	const questions = rowsUnder(markdown, 'Questions to press', 2);
	const saved = rowsUnder(markdown, 'Saved answers', 3).map(({ name, cells }): SavedAnswer => ({
		name,
		question: String(cells[0]),
		answer: String(cells[2]),
		pages: String(cells[1]).matchAll(PAGE_LINK).map((match) => groupsOf(match, 'path', 'title')).toArray()
	}));
	const names = [...page, ...lines, ...questions, ...saved].map((row) => row.name);
	const twice = names.find((name, index) => names.indexOf(name) !== index);
	if (twice !== undefined) throw new Error(`The Q&A's copy uses the name "${twice}" twice.`);
	return {
		page: Object.fromEntries(page.map(({ name, cells }) => [name, String(cells[0])])),
		lines: Object.fromEntries(lines.map(({ name, cells }) => [name, String(cells[1])])),
		questions: questions.map(({ name, cells }) => ({ name, page: String(cells[0]), question: String(cells[1]) })),
		saved
	};
}
